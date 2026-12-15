import type {
  DecisionRecordEntity,
  DecisionRecordSpec,
} from '@gpachnanda/plugin-decision-records-common';
import {
  DEFAULT_WEIGHTS,
  computeHealth,
  describeScoring,
  weightsFromConfig,
} from './computeHealth';

const NOW = new Date('2026-12-01T00:00:00Z');
const DAY = 86_400_000;
const ago = (days: number) =>
  new Date(NOW.getTime() - days * DAY).toISOString();

function rec(
  spec: Partial<DecisionRecordSpec> = {},
  kind: 'ADR' | 'RFC' = 'RFC',
): DecisionRecordEntity {
  return {
    apiVersion: 'decisions.backstage.io/v1alpha1',
    kind,
    metadata: { name: 'r' },
    spec: {
      status: 'accepted',
      statusCategory: 'accepted',
      lifecycle: 'adr',
      owner: 'group:default/team',
      template: 'madr',
      completeness: 1,
      diagrams: [],
      scope: 'default',
      location: 'central',
      ...spec,
    },
  };
}

describe('computeHealth', () => {
  it('T-MET-H-1 a complete, linked, reviewed record scores 100 with every check passed', () => {
    const h = computeHealth(
      rec({ decisionFor: ['component:default/x'] }, 'ADR'),
      NOW,
    );
    expect(h.score).toBe(100);
    expect(h.checks.every(c => c.passed && c.deduction === 0)).toBe(true);
  });

  it('T-MET-COV-2 lists every check with id, label, passed and deduction', () => {
    const h = computeHealth(rec(), NOW);
    expect(h.checks.map(c => c.id)).toEqual([
      'completeness',
      'stale-open',
      'review-overdue',
      'missing-owner',
      'broken-links',
      'superseded-without-successor',
      'numbering',
      'parse-error',
      'no-decision-for',
      'merged-without-review',
      'publish-failed',
      'diagram-alt',
      'unknown-status',
    ]);
    for (const c of h.checks)
      expect(c).toEqual({
        id: expect.any(String),
        label: expect.any(String),
        passed: true,
        deduction: 0,
        detail: expect.any(String),
      });
  });

  it('incomplete sections deduct weight × (1 − completeness)', () => {
    expect(computeHealth(rec({ completeness: 0.6 }), NOW).score).toBe(90);
  });

  it('a stale open record is penalised after staleProposalDays of silence, a fresh one is not', () => {
    const open = (days: number) =>
      rec({
        statusCategory: 'open',
        activity: {
          collectedAt: ago(0),
          commitCount: 1,
          lastCommitAt: ago(days),
          prs: [],
          branches: [],
        },
      });
    expect(computeHealth(open(41), NOW).score).toBe(85);
    expect(computeHealth(open(5), NOW).score).toBe(100);
  });

  it('an open record with a recent PR is not stale; one with no activity at all uses the entity date', () => {
    const pr = {
      number: 1,
      url: 'u',
      state: 'open' as const,
      title: 't',
      openedAt: ago(2),
      approvals: 0,
      commentCount: 0,
      reviewThreads: 0,
      resolvedThreads: 0,
      participants: 1,
    };
    expect(
      computeHealth(
        rec({
          statusCategory: 'open',
          activity: {
            collectedAt: ago(0),
            commitCount: 1,
            lastCommitAt: ago(90),
            prs: [pr],
            branches: [],
          },
        }),
        NOW,
      ).score,
    ).toBe(100);
    expect(
      computeHealth(rec({ statusCategory: 'open', date: '2026-01-01' }), NOW)
        .score,
    ).toBe(85);
    expect(computeHealth(rec({ statusCategory: 'open' }), NOW).score).toBe(100);
  });

  it('review overdue applies only to accepted records with a past reviewBy (category, not id: CNV-VOC-3)', () => {
    expect(
      computeHealth(rec({ status: 'ratified', reviewBy: '2026-06-01' }), NOW)
        .score,
    ).toBe(90);
    expect(computeHealth(rec({ reviewBy: '2027-06-01' }), NOW).score).toBe(100);
    expect(
      computeHealth(
        rec({ statusCategory: 'rejected', reviewBy: '2026-06-01' }),
        NOW,
      ).score,
    ).toBe(100);
  });

  it('missing owner: absent or group:default/unknown', () => {
    expect(computeHealth(rec({ owner: undefined }), NOW).score).toBe(90);
    expect(
      computeHealth(rec({ owner: 'group:default/unknown' }), NOW).score,
    ).toBe(90);
  });

  it('broken links deduct per warning and cap at 15', () => {
    const w = (n: number) =>
      rec({
        warnings: Array.from({ length: n }, () => ({
          code: 'BROKEN_LINK',
          message: 'x',
        })),
      });
    expect(computeHealth(w(2), NOW).score).toBe(90);
    expect(computeHealth(w(9), NOW).score).toBe(85);
  });

  it('superseded without a successor', () => {
    expect(
      computeHealth(rec({ statusCategory: 'superseded' }), NOW).score,
    ).toBe(90);
    expect(
      computeHealth(
        rec({ statusCategory: 'superseded', supersededBy: ['adr:default/b'] }),
        NOW,
      ).score,
    ).toBe(100);
  });

  it('numbering, parse error, no decisionFor (ADR only), publish failure, unknown status', () => {
    const codes = (...c: string[]) =>
      rec({ warnings: c.map(code => ({ code, message: 'm' })) });
    expect(computeHealth(codes('DUPLICATE_NUMBER'), NOW).score).toBe(95);
    expect(computeHealth(codes('NO_NUMBER'), NOW).score).toBe(95);
    expect(computeHealth(codes('BAD_FRONTMATTER'), NOW).score).toBe(80);
    expect(computeHealth(codes('UNKNOWN_TEMPLATE'), NOW).score).toBe(80);
    expect(computeHealth(codes('PUBLISH_FAILED'), NOW).score).toBe(95);
    expect(computeHealth(codes('UNKNOWN_STATUS'), NOW).score).toBe(95);
    expect(computeHealth(rec({}, 'ADR'), NOW).score).toBe(95);
  });

  it('diagram alt text deducts per diagram and caps at 6', () => {
    const d = (n: number) =>
      rec({
        warnings: Array.from({ length: n }, () => ({
          code: 'DIAGRAM_NO_ALT',
          message: 'x',
        })),
      });
    expect(computeHealth(d(1), NOW).score).toBe(98);
    expect(computeHealth(d(8), NOW).score).toBe(94);
  });

  it('merged without review looks at the latest merged PR', () => {
    const pr = (n: number, mergedAt: string, approvals: number) => ({
      number: n,
      url: 'u',
      state: 'merged' as const,
      title: 't',
      openedAt: ago(30),
      mergedAt,
      approvals,
      commentCount: 0,
      reviewThreads: 0,
      resolvedThreads: 0,
      participants: 1,
    });
    expect(
      computeHealth(
        rec({
          activity: {
            collectedAt: ago(0),
            commitCount: 2,
            prs: [pr(1, ago(20), 1), pr(2, ago(10), 0)],
            branches: [],
          },
        }),
        NOW,
      ).score,
    ).toBe(90);
    expect(
      computeHealth(
        rec({
          activity: {
            collectedAt: ago(0),
            commitCount: 2,
            prs: [pr(1, ago(20), 0), pr(2, ago(10), 2)],
            branches: [],
          },
        }),
        NOW,
      ).score,
    ).toBe(100);
  });

  it('clamps at 0 and honours custom weights', () => {
    const all = rec({
      completeness: 0,
      owner: undefined,
      statusCategory: 'superseded',
      warnings: [
        'BAD_FRONTMATTER',
        'PUBLISH_FAILED',
        'DUPLICATE_NUMBER',
        'UNKNOWN_STATUS',
      ].map(code => ({ code, message: 'm' })),
    });
    expect(
      computeHealth(all, NOW, {
        ...DEFAULT_WEIGHTS,
        incompleteSections: 100,
        parseError: 100,
      }).score,
    ).toBe(0);
    expect(
      computeHealth(rec({ completeness: 0.5 }), NOW, {
        ...DEFAULT_WEIGHTS,
        incompleteSections: 40,
      }).score,
    ).toBe(80);
  });
});

describe('the conditions behind the review, owner and merged-PR checks', () => {
  const check = (r: DecisionRecordEntity, id: string) =>
    computeHealth(r, NOW).checks.find(c => c.id === id)!;
  const pr = (
    over: Partial<{
      number: number;
      state: 'merged' | 'open' | 'closed';
      mergedAt: string | undefined;
      approvals: number;
    }>,
  ) => ({
    number: 1,
    url: 'u',
    state: 'merged' as const,
    title: 't',
    openedAt: ago(30),
    mergedAt: ago(5),
    approvals: 0,
    commentCount: 0,
    reviewThreads: 0,
    resolvedThreads: 0,
    participants: 1,
    ...over,
  });
  const withPrs = (prs: ReturnType<typeof pr>[]) =>
    rec({
      activity: { collectedAt: ago(0), commitCount: 1, prs, branches: [] },
    });

  it('T-MET-H-2 a review due exactly now is not overdue, and the check names the date when it is', () => {
    expect(
      check(rec({ reviewBy: NOW.toISOString() }), 'review-overdue').passed,
    ).toBe(true);
    const late = check(rec({ reviewBy: '2026-06-01' }), 'review-overdue');
    expect(late.passed).toBe(false);
    expect(late.detail).toBe('Review was due 2026-06-01');
  });

  it('T-MET-H-2 a review date that is not a date is not overdue, and a record without one passes', () => {
    expect(check(rec({ reviewBy: 'someday' }), 'review-overdue').passed).toBe(
      true,
    );
    expect(check(rec({}), 'review-overdue').passed).toBe(true);
  });

  it('T-MET-H-3 an empty owner counts as no owner, but a differently cased placeholder is an owner', () => {
    expect(check(rec({ owner: '' }), 'missing-owner').passed).toBe(false);
    expect(
      check(rec({ owner: 'group:default/Unknown' }), 'missing-owner').passed,
    ).toBe(true);
  });

  it('T-MET-H-4 the latest merged PR decides, whatever order the PRs arrive in, and its number is named', () => {
    const early = pr({ number: 1, mergedAt: ago(20), approvals: 1 });
    const late = pr({ number: 2, mergedAt: ago(10), approvals: 0 });
    for (const prs of [
      [early, late],
      [late, early],
    ]) {
      const c = check(withPrs(prs), 'merged-without-review');
      expect(c.passed).toBe(false);
      expect(c.detail).toBe('PR #2 merged with no approvals');
    }
  });

  it('T-MET-H-4 open, closed and undated PRs are ignored, and a record with no merged PR passes', () => {
    const unreviewed = { approvals: 0 };
    expect(
      check(
        withPrs([
          pr({ ...unreviewed, state: 'open', mergedAt: undefined }),
          pr({ ...unreviewed, state: 'closed' }),
          pr({ ...unreviewed, mergedAt: undefined }),
        ]),
        'merged-without-review',
      ).passed,
    ).toBe(true);
    expect(check(withPrs([]), 'merged-without-review').passed).toBe(true);
    expect(check(rec({}), 'merged-without-review').passed).toBe(true);
  });

  it('T-MET-H-4 one approval is enough, and an unreviewed PR older than a reviewed one does not count', () => {
    expect(
      check(withPrs([pr({ approvals: 1 })]), 'merged-without-review').passed,
    ).toBe(true);
    expect(
      check(
        withPrs([
          pr({ number: 1, mergedAt: ago(30), approvals: 0 }),
          pr({ number: 2, mergedAt: ago(3), approvals: 2 }),
        ]),
        'merged-without-review',
      ).passed,
    ).toBe(true);
  });
});

describe('health wording (MET-TXT-1)', () => {
  it('T-MET-TXT-5 uses the configured name and sentence for a check, filling the placeholders, and keeps the others', () => {
    const h = computeHealth(
      rec({ owner: 'group:default/unknown', completeness: 0.5 }),
      NOW,
      undefined,
      undefined,
      {
        'missing-owner': {
          label: 'Nobody answers for it',
          detail: 'No owner. {nothing}',
        },
        completeness: { detail: 'Only {percent}% filled in' },
      },
    );
    const by = (id: string) => h.checks.find(c => c.id === id)!;
    expect(by('missing-owner').label).toBe('Nobody answers for it');
    expect(by('missing-owner').detail).toBe('No owner. {nothing}');
    expect(by('completeness').detail).toBe('Only 50% filled in');
    expect(by('numbering').label).toBe('Numbering is unique');
  });

  it('T-MET-TXT-5 shows OK for a check that passed, whatever its wording', () => {
    const h = computeHealth(
      rec({ decisionFor: ['component:default/x'] }, 'ADR'),
      NOW,
      undefined,
      undefined,
      { numbering: { detail: 'Problem' } },
    );
    expect(h.checks.find(c => c.id === 'numbering')!.detail).toBe('OK');
  });
});

describe('configurable weights and the scoring description', () => {
  it('T-MET-COV-1 fills missing weights with defaults and rejects out-of-range or unknown ones', () => {
    expect(weightsFromConfig(undefined)).toEqual(DEFAULT_WEIGHTS);
    expect(weightsFromConfig({ staleOpen: 0 })).toEqual({
      ...DEFAULT_WEIGHTS,
      staleOpen: 0,
    });
    expect(() => weightsFromConfig({ staleOpen: 120 })).toThrow(/staleOpen/);
    expect(() => weightsFromConfig({ nope: 1 })).toThrow(/nope/);
  });

  it('describes every check the score uses, in order, with the configured maximum points', () => {
    const weights = { ...DEFAULT_WEIGHTS, missingOwner: 40 };
    const described = describeScoring(weights, 21);
    const emitted = computeHealth(rec({}), NOW, weights).checks.map(c => c.id);
    expect(described.map(d => d.id)).toEqual(emitted);
    expect(described.find(d => d.id === 'missing-owner')?.maxPoints).toBe(40);
    expect(described.find(d => d.id === 'stale-open')?.description).toMatch(
      /21 days/,
    );
    expect(described.every(d => d.label && d.description)).toBe(true);
  });
});
