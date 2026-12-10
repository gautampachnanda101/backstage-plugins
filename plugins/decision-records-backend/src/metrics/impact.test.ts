import type {
  DecisionRecordEntity,
  DecisionRecordSpec,
  PullRequestSummary,
} from '@gpachnanda/plugin-decision-records-common';
import {
  DEFAULT_IMPACT,
  ImpactConfig,
  impactFromConfig,
  impactRows,
} from './impact';
import { DEFAULT_SLA } from './sla';

const NOW = new Date('2026-12-01T00:00:00Z');

const pr = (over: Partial<PullRequestSummary> = {}): PullRequestSummary => ({
  number: 1,
  url: 'https://github.com/acme/r/pull/1',
  state: 'merged',
  title: 'PR',
  openedAt: '2026-05-20T00:00:00Z',
  mergedAt: '2026-05-27T00:00:00Z', // 7 days
  approvals: 1,
  commentCount: 0,
  reviewThreads: 0,
  resolvedThreads: 0,
  participants: 3,
  ...over,
});
function rec(
  name: string,
  kind: 'ADR' | 'RFC',
  spec: Partial<DecisionRecordSpec> = {},
  prs: PullRequestSummary[] = [],
): DecisionRecordEntity {
  return {
    apiVersion: 'decisions.backstage.io/v1alpha1',
    kind,
    metadata: { name, title: `Title ${name}` },
    spec: {
      status: 'accepted',
      statusCategory: 'accepted',
      lifecycle: 'l',
      template: 'madr',
      completeness: 1,
      diagrams: [],
      scope: 's',
      location: 'central',
      ...spec,
      ...(prs.length
        ? {
            activity: {
              collectedAt: '2026-06-01T00:00:00Z',
              commitCount: 1,
              prs,
              branches: [],
            },
          }
        : {}),
    },
  };
}
const adr = (
  n: string,
  s: Partial<DecisionRecordSpec> = {},
  prs: PullRequestSummary[] = [],
) => rec(n, 'ADR', s, prs);

const core = adr(
  'core',
  {
    date: '2026-06-01', // 183 days before NOW
    decisionFor: ['component:default/c1', 'component:default/c2'],
    implementsRfc: 'rfc:default/r',
  },
  [pr()],
);
const world = [
  core,
  adr('refA', { relatesTo: ['adr:default/core'] }),
  adr('refB', { relatesTo: ['adr:default/core'] }),
  rec('r', 'RFC'),
];
const score = (records = world, cfg: ImpactConfig = DEFAULT_IMPACT) =>
  impactRows(records, cfg, DEFAULT_SLA, NOW);
const of = (
  name: string,
  records = world,
  cfg: ImpactConfig = DEFAULT_IMPACT,
) => score(records, cfg).find(r => r.ref.endsWith(`/${name}`))!;
const factor = (
  name: string,
  id: string,
  records = world,
  cfg = DEFAULT_IMPACT,
) => of(name, records, cfg).factors.find(f => f.id === id)!;

describe('impactRows', () => {
  it('T-MET-IMP-1 scores each factor of a record from its links, git data and age', () => {
    const f = (id: string) => factor('core', id);
    // 2 things decided for + 2 records that refer to it = 4 of 5
    expect(f('reach')).toMatchObject({ value: 0.8, points: 20, maxPoints: 25 });
    expect(f('adoption')).toMatchObject({
      value: 0.4,
      points: 8,
      maxPoints: 20,
    });
    expect(f('implementation')).toMatchObject({ value: 1, points: 15 });
    expect(f('durability')).toMatchObject({ value: 0.5, points: 7.5 });
    expect(f('engagement')).toMatchObject({ value: 0.6, points: 6 });
    expect(f('timeliness')).toMatchObject({ value: 1, points: 10 });
    expect(f('reviewed')).toMatchObject({ value: 1, points: 5 });
    expect(of('core').score).toBe(71.5);
  });

  it('T-MET-IMP-1 scores nothing for a record with no links, no git data and no date', () => {
    const bare = of('refA');
    expect(bare.factors.every(f => f.value === 0)).toBe(true);
    expect(bare.score).toBe(0);
  });

  it('T-MET-IMP-1 stops counting at the cap', () => {
    const many = [
      adr('popular', { date: '2020-01-01' }, [pr({ participants: 40 })]),
      ...Array.from({ length: 7 }, (_, i) =>
        adr(`fan${i}`, { relatesTo: ['adr:default/popular'] }),
      ),
    ];
    const f = (id: string) => factor('popular', id, many).value;
    expect(f('adoption')).toBe(1);
    expect(f('reach')).toBe(1);
    expect(f('engagement')).toBe(1);
    expect(f('durability')).toBe(1);
  });

  it('T-MET-IMP-1 gives an RFC credit for the ADRs that carry it out, and an ADR for a merged pull request', () => {
    expect(factor('r', 'implementation').value).toBe(1);
    const unmerged = adr('u', { implementsRfc: 'rfc:default/r' }, [
      pr({ state: 'open', mergedAt: undefined }),
    ]);
    expect(factor('u', 'implementation', [unmerged]).value).toBe(0);
    expect(factor('refA', 'implementation').value).toBe(0);
  });

  it('T-MET-IMP-1 counts durability only while a record is accepted and not superseded, and falls back to the first commit date', () => {
    const superseded = adr('old', {
      date: '2020-01-01',
      supersededBy: ['adr:default/new'],
    });
    expect(factor('old', 'durability', [superseded]).value).toBe(0);
    const rejected = adr('rej', {
      date: '2020-01-01',
      statusCategory: 'rejected',
    });
    expect(factor('rej', 'durability', [rejected]).value).toBe(0);
    const dated = adr('git', {}, [pr()]);
    dated.spec.activity!.firstCommitAt = '2020-01-01T00:00:00Z';
    expect(factor('git', 'durability', [dated]).value).toBe(1);
  });

  it('T-MET-IMP-1 judges timeliness against the decision limit of the record, and reviewed against the latest merged pull request', () => {
    const slow = adr('slow', {}, [
      pr({
        openedAt: '2026-01-01T00:00:00Z',
        mergedAt: '2026-05-01T00:00:00Z',
      }),
    ]);
    expect(factor('slow', 'timeliness', [slow]).value).toBe(0);
    const unreviewed = adr('un', {}, [pr({ approvals: 0 })]);
    expect(factor('un', 'reviewed', [unreviewed]).value).toBe(0);
    const open = adr('op', {}, [pr({ state: 'open', mergedAt: undefined })]);
    expect(factor('op', 'timeliness', [open]).value).toBe(0);
    expect(factor('op', 'reviewed', [open]).value).toBe(0);
  });

  it('T-MET-IMP-2 changes the score with configured weights', () => {
    const cfg = impactFromConfig({
      weights: {
        reach: 0,
        adoption: 0,
        implementation: 0,
        durability: 0,
        engagement: 0,
        timeliness: 0,
        reviewed: 100,
      },
    });
    expect(of('core', world, cfg).score).toBe(100);
    expect(of('refA', world, cfg).score).toBe(0);
  });

  it('T-MET-IMP-3 makes the factors add up to the score, and explains each one', () => {
    const c = of('core');
    expect(
      Math.round(c.factors.reduce((n, f) => n + f.points, 0) * 10) / 10,
    ).toBe(c.score);
    expect(c.factors.map(f => f.id)).toEqual([
      'reach',
      'adoption',
      'implementation',
      'durability',
      'engagement',
      'timeliness',
      'reviewed',
    ]);
    expect(
      c.factors.every(f => f.label.length > 0 && f.detail.length > 0),
    ).toBe(true);
  });

  it('T-MET-IMP-3 gives a percentile and a band among records of the same kind, and not-enough-data under 10', () => {
    const cfg = impactFromConfig({
      reachCap: 20,
      weights: {
        reach: 100,
        adoption: 0,
        implementation: 0,
        durability: 0,
        engagement: 0,
        timeliness: 0,
        reviewed: 0,
      },
    });
    const twelve = Array.from({ length: 12 }, (_, i) =>
      adr(`n${i + 1}`, {
        decisionFor: Array.from(
          { length: i + 1 },
          (_x, k) => `component:default/c${i}-${k}`,
        ),
      }),
    );
    const rows = score(twelve, cfg);
    expect(rows.map(r => r.score)).toEqual([
      60, 55, 50, 45, 40, 35, 30, 25, 20, 15, 10, 5,
    ]);
    const by = (n: number) => rows.find(r => r.ref.endsWith(`/n${n}`))!;
    expect([by(12).percentile, by(12).band]).toEqual([96, 'high']);
    expect([by(11).percentile, by(11).band]).toEqual([88, 'typical']);
    expect([by(2).percentile, by(2).band]).toEqual([13, 'typical']);
    expect([by(1).percentile, by(1).band]).toEqual([4, 'low']);
    const nine = score(twelve.slice(0, 9), cfg);
    expect(new Set(nine.map(r => r.band))).toEqual(
      new Set(['not-enough-data']),
    );
    expect(nine[0].percentile).toBeGreaterThan(nine[8].percentile);
  });

  it('T-MET-IMP-3 puts records with equal scores in the middle, and ranks each kind on its own', () => {
    const tens = Array.from({ length: 10 }, (_, i) => adr(`e${i}`));
    expect(new Set(score(tens).map(r => r.band))).toEqual(new Set(['typical']));
    const mixed = score([...tens, rec('only-rfc', 'RFC')]);
    expect(mixed.find(r => r.kind === 'RFC')!.band).toBe('not-enough-data');
  });

  it('T-MET-IMP-3 lists the highest score first, then by reference, and carries the unit', () => {
    const inUnit = adr('u1', { org: 'group:default/pay' });
    const rows = score([adr('b'), adr('a'), core, inUnit]);
    expect(rows[0].ref).toBe('adr:default/core');
    expect(rows.slice(1).map(r => r.ref)).toEqual([
      'adr:default/a',
      'adr:default/b',
      'adr:default/u1',
    ]);
    expect(rows.find(r => r.ref.endsWith('/u1'))!.unit).toBe('pay');
    expect(rows.find(r => r.ref.endsWith('/a'))).not.toHaveProperty('unit');
  });

  it('T-MET-IMP-4 needs only the records and the clock', () => {
    expect(score().length).toBe(world.length);
  });
});

describe('impactRows details', () => {
  it('T-MET-IMP-1 uses the latest merged pull request, counts the participants, and falls back to the name for a missing title', () => {
    const first = pr({
      number: 1,
      mergedAt: '2026-05-01T00:00:00Z',
      openedAt: '2026-04-29T00:00:00Z',
      approvals: 0,
      participants: 1,
    });
    const latest = pr({
      number: 2,
      mergedAt: '2026-05-27T00:00:00Z',
      approvals: 2,
      participants: 1,
    });
    const r = adr('two', {}, [first, latest]);
    delete r.metadata.title;
    const [row] = score([r]);
    expect(row.title).toBe('two');
    expect(row.factors.find(f => f.id === 'reviewed')!.value).toBe(1);
    expect(row.factors.find(f => f.id === 'engagement')!.detail).toMatch(
      /^People who took part: 1\./,
    );
  });
});

describe('impact wording (MET-TXT-1)', () => {
  const withTexts = (factors: unknown) => impactFromConfig({ factors });
  const first = (cfg: ImpactConfig) => score(world, cfg)[0];

  it('T-MET-TXT-4 uses the configured name and sentence, filling the placeholders', () => {
    const cfg = withTexts({
      durability: {
        label: 'Staying power',
        detail: 'Standing for {days} days (top at {cap}).',
      },
    });
    const f = first(cfg).factors.find(x => x.id === 'durability')!;
    expect(f.label).toBe('Staying power');
    expect(f.detail).toMatch(/^Standing for \d+ days \(top at 365\)\.$/);
  });

  it('T-MET-TXT-4 uses the not-met sentence only when the factor is not met, and falls back to the built-in wording', () => {
    const rows = score(
      world,
      withTexts({
        reviewed: { detail: 'Approved.', detailNotMet: 'Not approved.' },
        implementation: { detailNotMet: 'Nobody built it.' },
      }),
    );
    const details = rows.flatMap(r =>
      r.factors.filter(f => f.id === 'reviewed').map(f => [f.value, f.detail]),
    );
    expect(details).toContainEqual([1, 'Approved.']);
    expect(details).toContainEqual([0, 'Not approved.']);
    expect(
      rows.some(r =>
        r.factors.some(
          f => f.id === 'implementation' && f.detail === 'Nobody built it.',
        ),
      ),
    ).toBe(true);
    expect(
      rows.some(r =>
        r.factors.some(
          f =>
            f.id === 'timeliness' &&
            f.value === 0 &&
            /Time taken/.test(f.detail),
        ),
      ),
    ).toBe(true);
  });

  it('T-MET-TXT-4 rejects a factor name that does not exist', () => {
    expect(() => withTexts({ luck: { label: 'x' } })).toThrow(
      /impact\.factors is not valid/,
    );
  });
});

describe('impactFromConfig', () => {
  it('T-MET-IMP-2 defaults to weights that add up to 100', () => {
    const w = DEFAULT_IMPACT.weights;
    expect(Object.values(w).reduce((a, b) => a + b, 0)).toBe(100);
    expect(w).toEqual({
      reach: 25,
      adoption: 20,
      implementation: 15,
      durability: 15,
      engagement: 10,
      timeliness: 10,
      reviewed: 5,
    });
    expect(impactFromConfig(undefined)).toEqual(DEFAULT_IMPACT);
  });

  it('T-MET-IMP-2 rejects weights that add up to 99 or 101, naming the key, and unknown keys and caps', () => {
    expect(() => impactFromConfig({ weights: { reach: 24 } })).toThrow(
      /impact\.weights.*100/,
    );
    expect(() => impactFromConfig({ weights: { reach: 26 } })).toThrow(
      /impact\.weights.*100/,
    );
    expect(() =>
      impactFromConfig({ weights: { reach: 20, reviewed: 10 } }),
    ).not.toThrow();
    expect(() => impactFromConfig({ weights: { luck: 1 } })).toThrow(
      /metrics\.impact/,
    );
    expect(() => impactFromConfig({ reachCap: 0 })).toThrow(/metrics\.impact/);
    expect(impactFromConfig({ reachCap: 9 }).reachCap).toBe(9);
  });
});
