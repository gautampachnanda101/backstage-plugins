import type {
  DecisionRecordEntity,
  PullRequestSummary,
} from '@gpachnanda/plugin-decision-records-common';
import { ActionCatalogue } from './actions';
import {
  DEFAULT_SLA,
  elapsedHours,
  limitsFor,
  slaFromConfig,
  slaReport,
  slaStatus,
  readableHours,
} from './sla';

// Friday 4 December 2026, 12:00 UTC
const FRI = new Date('2026-12-04T12:00:00Z');
const ago = (hours: number, now = FRI) =>
  new Date(now.getTime() - hours * 3_600_000).toISOString();

describe('limitsFor', () => {
  it('T-MET-SLA-1 has the built-in limits per kind', () => {
    expect(limitsFor(DEFAULT_SLA, undefined, 'ADR')).toEqual({
      firstReviewHours: 48,
      decisionDays: 14,
    });
    expect(limitsFor(DEFAULT_SLA, undefined, 'RFC')).toEqual({
      firstReviewHours: 72,
      decisionDays: 30,
    });
  });

  it('T-MET-SLA-1 lets the most specific setting win, field by field: unit and kind, unit, kind, top level, built-in', () => {
    const cfg = slaFromConfig({
      firstReviewHours: 40,
      byKind: { ADR: { firstReviewHours: 30, decisionDays: 10 } },
      byUnit: {
        pay: {
          firstReviewHours: 20,
          byKind: { ADR: { firstReviewHours: 8 } },
        },
      },
    });
    // unit + kind, then the unit's own, then the kind's, for the other field
    expect(limitsFor(cfg, 'pay', 'ADR')).toEqual({
      firstReviewHours: 8,
      decisionDays: 10,
    });
    // the unit's own value beats the kind's
    expect(limitsFor(cfg, 'pay', 'RFC')).toEqual({
      firstReviewHours: 20,
      decisionDays: 30,
    });
    // another unit: the kind's value, then the top-level one
    expect(limitsFor(cfg, 'fin', 'ADR')).toEqual({
      firstReviewHours: 30,
      decisionDays: 10,
    });
    expect(limitsFor(cfg, undefined, 'RFC')).toEqual({
      firstReviewHours: 40,
      decisionDays: 30,
    });
  });
});

describe('slaFromConfig', () => {
  it('T-MET-SLA-1 defaults to excluding weekends and rejects bad values naming the key', () => {
    expect(slaFromConfig(undefined)).toEqual(DEFAULT_SLA);
    expect(DEFAULT_SLA.excludeWeekends).toBe(true);
    expect(slaFromConfig({ excludeWeekends: false }).excludeWeekends).toBe(
      false,
    );
    expect(() => slaFromConfig({ firstReviewHours: 0 })).toThrow(/reviewSla/);
    expect(() => slaFromConfig({ byKind: { SPEC: {} } })).toThrow(/reviewSla/);
  });
});

describe('elapsedHours', () => {
  const FRI_18 = '2026-12-04T18:00:00Z';
  const MON_06 = new Date('2026-12-07T06:00:00Z');
  it('T-MET-SLA-2 counts the weekend or leaves it out', () => {
    expect(elapsedHours(FRI_18, MON_06, false)).toBe(60);
    expect(elapsedHours(FRI_18, MON_06, true)).toBe(12);
  });
  it('T-MET-SLA-2 counts a weekday span exactly, and is zero for a span inside a weekend', () => {
    expect(elapsedHours('2026-12-02T00:00:00Z', FRI, true)).toBe(60);
    expect(
      elapsedHours(
        '2026-12-05T08:00:00Z',
        new Date('2026-12-06T20:00:00Z'),
        true,
      ),
    ).toBe(0);
    expect(elapsedHours(FRI.toISOString(), FRI, true)).toBe(0);
  });
});

describe('readableHours', () => {
  it('says hours up to two days, then days, then years with one decimal', () => {
    expect(readableHours(60 - 20)).toBe('40 hours');
    expect(readableHours(47.9)).toBe('47.9 hours');
    expect(readableHours(48)).toBe('2 days');
    expect(readableHours(336)).toBe('14 days');
    expect(readableHours(24 * 364)).toBe('364 days');
    expect(readableHours(50553.2)).toBe('5.8 years');
  });
});

describe('slaStatus', () => {
  it('T-MET-SLA-2 is ok below 75% of the limit, at-risk from 75% to the limit, breached beyond it', () => {
    expect(slaStatus(35.9, 48)).toBe('ok'); // 74.8%
    expect(slaStatus(36, 48)).toBe('at-risk'); // 75%
    expect(slaStatus(48, 48)).toBe('at-risk'); // 100%
    expect(slaStatus(48.5, 48)).toBe('breached'); // 101%
  });
});

const pr = (
  n: number,
  over: Partial<PullRequestSummary> = {},
): PullRequestSummary => ({
  number: n,
  url: `https://github.com/acme/repo/pull/${n}`,
  state: 'open',
  title: `PR ${n}`,
  openedAt: ago(1),
  approvals: 0,
  commentCount: 0,
  reviewThreads: 0,
  resolvedThreads: 0,
  participants: 0,
  ...over,
});
function rec(
  name: string,
  prs: PullRequestSummary[],
  over: { kind?: 'ADR' | 'RFC'; org?: string; repo?: string } = {},
): DecisionRecordEntity {
  return {
    apiVersion: 'decisions.backstage.io/v1alpha1',
    kind: over.kind ?? 'ADR',
    metadata: {
      name,
      annotations: { 'decisions.backstage.io/repo': over.repo ?? 'acme/repo' },
    },
    spec: {
      status: 'proposed',
      statusCategory: 'open',
      lifecycle: 'l',
      template: 'madr',
      completeness: 1,
      diagrams: [],
      scope: 's',
      location: 'central',
      ...(over.org ? { org: over.org } : {}),
      activity: { collectedAt: ago(0), commitCount: 1, prs, branches: [] },
    },
  };
}
const noWeekends = { ...DEFAULT_SLA, excludeWeekends: false };
const report = (
  records: DecisionRecordEntity[],
  opts: { repo?: string; status?: string } = {},
  cfg = noWeekends,
) => slaReport(records, cfg, new ActionCatalogue(), FRI, opts);

describe('slaReport', () => {
  // ADR first-review limit 48 h: 10 h ok, 40 h at-risk, 60 h breached; one with a review 10 days in (decision limit 14 d)
  const records = [
    rec('ok', [pr(1, { openedAt: ago(10) })]),
    rec('risk', [pr(2, { openedAt: ago(40) })]),
    rec('late', [pr(3, { openedAt: ago(60) })], { repo: 'acme/other' }),
    rec('reviewed', [pr(4, { openedAt: ago(240), firstReviewAt: ago(200) })]),
    rec('merged', [
      pr(5, {
        state: 'merged',
        openedAt: ago(500),
        mergedAt: ago(100),
        firstReviewAt: ago(490),
      }),
    ]),
  ];

  it('T-MET-SLA-3 lists open pull requests, longest wait first, with the elapsed time, limit and status', () => {
    const { items } = report(records);
    expect(
      items.map(i => [i.number, i.elapsedHours, i.limitHours, i.status]),
    ).toEqual([
      [4, 240, 336, 'ok'], // has a review: judged against 14 days = 336 h, 71%
      [3, 60, 48, 'breached'],
      [2, 40, 48, 'at-risk'],
      [1, 10, 48, 'ok'],
    ]);
  });

  it('T-MET-SLA-3 summarises the counts, and the share of recent pull requests that were reviewed in time', () => {
    const { summary } = report(records);
    expect(summary.counts).toEqual({ ok: 2, 'at-risk': 1, breached: 1 });
    // last 90 days: #5 reviewed after 10 h (in time), #4 reviewed after 40 h (in time); #3 breached without a review;
    // #2 and #1 are still waiting within the limit, so they are not counted yet: 2 of 3
    expect(summary.compliance).toBe(67);
  });

  it('T-MET-SLA-3 has no compliance figure until a pull request is decided', () => {
    expect(report([]).summary).toEqual({
      counts: { ok: 0, 'at-risk': 0, breached: 0 },
      compliance: null,
    });
    expect(report([rec('only', [pr(1)])]).summary.compliance).toBeNull();
  });

  it('T-MET-SLA-3 filters by repository and status, and counts a pull request on two records once', () => {
    expect(
      report(records, { repo: 'acme/other' }).items.map(i => i.number),
    ).toEqual([3]);
    expect(
      report(records, { status: 'breached' }).items.map(i => i.number),
    ).toEqual([3]);
    const shared = pr(9, { openedAt: ago(5) });
    expect(report([rec('x', [shared]), rec('y', [shared])]).items).toHaveLength(
      1,
    );
    expect(() => report(records, { status: 'late' })).toThrow(/status must be/);
  });

  it('T-MET-SLA-3 judges an RFC by its own, longer limits, and a unit by its own', () => {
    const rfc = rec('rfc', [pr(6, { openedAt: ago(60) })], { kind: 'RFC' });
    expect(report([rfc]).items[0]).toMatchObject({
      limitHours: 72,
      status: 'at-risk',
    });
    const cfg = slaFromConfig({
      excludeWeekends: false,
      byUnit: { pay: { firstReviewHours: 24 } },
    });
    const inPay = rec('p', [pr(7, { openedAt: ago(30) })], {
      org: 'group:default/pay',
    });
    expect(
      slaReport([inPay], cfg, new ActionCatalogue(), FRI, {}).items[0],
    ).toMatchObject({
      limitHours: 24,
      status: 'breached',
    });
  });

  it('T-MET-SLA-2 leaves the weekend out of the wait by default', () => {
    const MON = new Date('2026-12-07T06:00:00Z');
    const r = rec('wk', [pr(8, { openedAt: '2026-12-04T18:00:00Z' })]);
    const withWeekend = slaReport(
      [r],
      noWeekends,
      new ActionCatalogue(),
      MON,
      {},
    );
    const without = slaReport([r], DEFAULT_SLA, new ActionCatalogue(), MON, {});
    expect(withWeekend.items[0]).toMatchObject({
      elapsedHours: 60,
      status: 'breached',
    });
    expect(without.items[0]).toMatchObject({ elapsedHours: 12, status: 'ok' });
  });

  it('T-MET-SLA-4 gives an at-risk or breached pull request a link and the action text, and an ok one none', () => {
    const { items } = report(records);
    const byNumber = (n: number) => items.find(i => i.number === n)!;
    expect(byNumber(3).action).toEqual({
      code: 'SLA_BREACHED',
      label: 'Ask for a review',
      detail:
        'This pull request has waited 2.5 days, past its limit. Ask a reviewer now.',
      link: 'https://github.com/acme/repo/pull/3',
    });
    expect(byNumber(2).action).toMatchObject({
      code: 'SLA_AT_RISK',
      label: 'Ask for a review',
    });
    expect(byNumber(1)).not.toHaveProperty('action');
  });

  it('T-MET-SLA-5 needs only the records, with no source control call', () => {
    expect(report(records).items.length).toBeGreaterThan(0);
  });

  it('T-MET-SLA-3 copes with a record with no activity or repository, a pull request older than 90 days, and equal waits', () => {
    const none = rec('none', []);
    delete none.spec.activity;
    delete none.metadata.annotations;
    const old = rec('old', [
      pr(20, {
        state: 'merged',
        openedAt: ago(24 * 100),
        firstReviewAt: ago(24 * 100 - 1),
      }),
    ]);
    const a = rec('a', [pr(21, { openedAt: ago(10) })]);
    const b = rec('b', [pr(22, { openedAt: ago(10) })]);
    const noRepo = rec('r', [pr(23, { openedAt: ago(5) })]);
    delete noRepo.metadata.annotations;
    const out = report([none, old, b, a, noRepo]);
    expect(out.summary.compliance).toBeNull(); // the old one is outside the 90 days
    expect(out.items.map(i => i.number)).toEqual([21, 22, 23]);
    expect(out.items[2]).not.toHaveProperty('repo');
  });
});
