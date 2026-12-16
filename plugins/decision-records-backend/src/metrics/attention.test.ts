import type {
  DecisionRecordEntity,
  DecisionRecordSpec,
  RepositoryInsights,
  RepositoryInsightsEntity,
} from '@gpachnanda/plugin-decision-records-common';
import {
  AttentionInput,
  attentionFromConfig,
  attentionRows,
  DEFAULT_ATTENTION,
} from './attention';
import { DEFAULT_WEIGHTS } from './computeHealth';

const NOW = new Date('2026-12-01T00:00:00Z');

function rec(
  name: string,
  spec: Partial<DecisionRecordSpec> = {},
  kind: 'ADR' | 'RFC' = 'ADR',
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
      owner: 'group:default/team',
      decisionFor: ['component:default/payments'],
      ...spec,
    },
  } as DecisionRecordEntity;
}

const insights = (over: {
  ci?: boolean;
  firstReview?: number;
  unreviewed?: number;
  busFactor?: number;
  stale?: number;
  release?: number;
}): RepositoryInsights => ({
  collectedAt: '2026-11-30T00:00:00Z',
  headSha: 'abc',
  windowDays: 90,
  pullRequests: {
    openPullRequests: 0,
    mergedPerWeek: 1,
    ...(over.firstReview !== undefined
      ? { medianHoursToFirstReview: over.firstReview }
      : {}),
    ...(over.unreviewed !== undefined
      ? { mergedWithoutReviewPercent: over.unreviewed }
      : {}),
  },
  ...(over.ci !== undefined ? { ci: { defaultBranchCiPassing: over.ci } } : {}),
  branches: {
    staleBranchCount: over.stale ?? 0,
    unmergedBranchCount: 0,
    commitsPerWeek: 1,
    changedFilesPerWeek: 1,
    ...(over.release !== undefined
      ? { daysSinceLastRelease: over.release }
      : {}),
  },
  ownership: {
    activeAuthors: 3,
    hasCatalogOwner: true,
    ...(over.busFactor !== undefined ? { busFactor: over.busFactor } : {}),
  },
});
const repo = (
  name: string,
  over: Parameters<typeof insights>[0],
  owner = 'group:default/team',
): RepositoryInsightsEntity =>
  ({
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Resource',
    metadata: { name },
    spec: {
      type: 'repository-insights',
      owner,
      insights: insights(over),
    },
  } as RepositoryInsightsEntity);
const comp = (name: string, type: string, owner = 'group:default/team') => ({
  ref: `component:default/${name}`,
  title: `Component ${name}`,
  type,
  owner,
});

const run = (
  input: Partial<AttentionInput>,
  kind: 'adr' | 'rfc' | 'component' | 'service',
  rank: 'checks' | 'score' | 'rules',
  cfg = DEFAULT_ATTENTION,
  ownerFilter?: (owner?: string) => boolean,
) =>
  attentionRows(
    { records: [], repositories: [], components: [], ...input },
    {
      kind,
      rank,
      cfg,
      weights: DEFAULT_WEIGHTS,
      staleProposalDays: 30,
      healthTexts: {},
      now: NOW,
      ownerFilter,
    },
  );
const refs = (r: ReturnType<typeof run>) => r.items.map(i => i.ref);

describe('attentionFromConfig', () => {
  it('T-MET-ATT-7 uses the defaults of the spec when nothing is set', () => {
    expect(attentionFromConfig(undefined)).toEqual(DEFAULT_ATTENTION);
    expect(DEFAULT_ATTENTION).toMatchObject({
      rank: 'checks',
      weights: {
        ciFailing: 30,
        slowFirstReview: 20,
        mergedWithoutReview: 15,
        lowBusFactor: 15,
        staleBranches: 10,
        noRecentRelease: 10,
      },
      thresholds: {
        reviewSlaHours: 24,
        maxMergedWithoutReviewPercent: 20,
        minBusFactor: 2,
        maxStaleBranches: 0,
        maxDaysSinceRelease: 180,
      },
    });
    expect(DEFAULT_ATTENTION.rules.adr).toEqual([
      'review-overdue',
      'stale-open',
      'merged-without-review',
      'completeness',
      'missing-owner',
    ]);
    expect(DEFAULT_ATTENTION.rules.service).toEqual([
      'ciFailing',
      'mergedWithoutReview',
      'slowFirstReview',
      'lowBusFactor',
      'staleBranches',
      'noRecentRelease',
    ]);
  });

  it('T-MET-ATT-7 merges what is set over the defaults', () => {
    const c = attentionFromConfig({
      rank: 'rules',
      weights: { ciFailing: 50 },
      thresholds: { reviewSlaHours: 8 },
      rules: { rfc: ['completeness'], component: ['staleBranches'] },
      checks: { ciFailing: { label: 'Green builds', detail: 'Red build' } },
    });
    expect(c.rank).toBe('rules');
    expect(c.weights.ciFailing).toBe(50);
    expect(c.weights.staleBranches).toBe(10);
    expect(c.thresholds.reviewSlaHours).toBe(8);
    expect(c.thresholds.minBusFactor).toBe(2);
    expect(c.rules.rfc).toEqual(['completeness']);
    expect(c.rules.adr).toEqual(DEFAULT_ATTENTION.rules.adr);
    expect(c.rules.component).toEqual(['staleBranches']);
    expect(c.texts.ciFailing).toEqual({
      label: 'Green builds',
      detail: 'Red build',
    });
  });

  it.each([
    ['a rank that does not exist', { rank: 'best' }, 'attention'],
    ['a weight over 100', { weights: { ciFailing: 101 } }, 'attention'],
    ['a negative threshold', { thresholds: { minBusFactor: -1 } }, 'attention'],
    ['a key that does not belong', { speed: 1 }, 'attention'],
    [
      'a repeated rule id',
      { rules: { adr: ['completeness', 'completeness'] } },
      'attention.rules.adr',
    ],
    [
      'a repository rule on a record kind',
      { rules: { adr: ['ciFailing'] } },
      'attention.rules.adr',
    ],
    [
      'a record rule on a component kind',
      { rules: { component: ['completeness'] } },
      'attention.rules.component',
    ],
    [
      'wording for a check that does not exist',
      { checks: { nope: { label: 'x' } } },
      'attention.checks',
    ],
  ])('T-MET-ATT-7 rejects %s, naming the setting', (_n, raw, where) => {
    expect(() => attentionFromConfig(raw)).toThrow(
      `decisionRecords.metrics.${where}`,
    );
  });
});

describe('attentionRows for records', () => {
  const overdue = { reviewBy: '2026-01-01' }; // review-overdue: 10
  const incomplete = { completeness: 0 }; // completeness: 25
  const noOwner = { owner: undefined }; // missing-owner: 10

  it('T-MET-ATT-2 lists only records with a failing check, most failing checks first, then points, then title', () => {
    const records = [
      rec('fine'),
      rec('b-one', incomplete), // 1 failing, 25 points
      rec('a-two', { ...overdue, ...noOwner }), // 2 failing, 20 points
      rec('c-one-small', overdue), // 1 failing, 10 points
      rec('a-one-small', overdue), // 1 failing, 10 points, sorts before c by title
    ];
    const out = run({ records }, 'adr', 'checks');
    expect(refs(out)).toEqual([
      'adr:default/a-two',
      'adr:default/b-one',
      'adr:default/a-one-small',
      'adr:default/c-one-small',
    ]);
    expect(out.items.map(i => i.rank)).toEqual([1, 2, 3, 4]);
    expect(out.total).toBe(4);
    expect(out.unranked).toBe(0);
    expect(out.items[0]).toMatchObject({
      kind: 'adr',
      title: 'Title a-two',
      failing: 2,
    });
    expect(out.items[0].reasons.map(r => r.id).sort()).toEqual([
      'missing-owner',
      'review-overdue',
    ]);
    expect(out.items[0].reasons[0]).toEqual(
      expect.objectContaining({
        label: expect.any(String),
        detail: expect.any(String),
        points: expect.any(Number),
      }),
    );
  });

  it('T-MET-ATT-2 refs a record in the namespace it lives in, so equal names in two namespaces stay apart', () => {
    const inNamespace = (name: string, namespace: string) => ({
      ...rec(name, incomplete),
      metadata: { name, namespace },
    });
    const records = [
      inNamespace('adr-7', 'payments'),
      inNamespace('adr-7', 'default'),
      { ...rec('adr-8', incomplete), metadata: { name: 'adr-8' } }, // no namespace means default
    ];
    expect(refs(run({ records }, 'adr', 'checks')).sort()).toEqual([
      'adr:default/adr-7',
      'adr:default/adr-8',
      'adr:payments/adr-7',
    ]);
  });

  it('T-MET-ATT-2 keeps ADRs and RFCs apart', () => {
    const records = [rec('adr-1', incomplete), rec('rfc-1', incomplete, 'RFC')];
    expect(refs(run({ records }, 'adr', 'checks'))).toEqual([
      'adr:default/adr-1',
    ]);
    expect(refs(run({ records }, 'rfc', 'checks'))).toEqual([
      'rfc:default/rfc-1',
    ]);
  });

  it('T-MET-ATT-2a says how many records of the kind it looked at, so an empty list can be told from a list with nothing wrong', () => {
    const records = [
      rec('fine'),
      rec('also-fine'),
      rec('bad', incomplete),
      rec('rfc-1', incomplete, 'RFC'),
    ];
    // three ADRs looked at, one of them failing
    expect(run({ records }, 'adr', 'checks')).toMatchObject({
      considered: 3,
      total: 1,
    });
    // an RFC is not an ADR
    expect(run({ records }, 'rfc', 'checks').considered).toBe(1);
    // no records of the kind at all, such as before the first scan has found any
    expect(run({ records: [] }, 'adr', 'checks')).toMatchObject({
      considered: 0,
      total: 0,
    });
  });

  it('T-MET-ATT-3 ranks by health score when asked: the lowest score first', () => {
    const records = [
      rec('two-small', { ...overdue, ...noOwner }), // score 80, 2 failing
      rec('one-big', incomplete), // score 75, 1 failing
    ];
    expect(refs(run({ records }, 'adr', 'checks'))[0]).toBe(
      'adr:default/two-small',
    );
    const byScore = run({ records }, 'adr', 'score');
    expect(refs(byScore)).toEqual([
      'adr:default/one-big',
      'adr:default/two-small',
    ]);
    expect(byScore.items.map(i => i.score)).toEqual([75, 80]);
  });

  it('T-MET-ATT-3 breaks a tie in score by failing checks, then title', () => {
    const records = [
      rec('b', { ...overdue }), // 90, 1 failing
      rec('a', { ...overdue }), // 90, 1 failing
    ];
    expect(refs(run({ records }, 'adr', 'score'))).toEqual([
      'adr:default/a',
      'adr:default/b',
    ]);
  });

  it('T-MET-ATT-6 follows the rule sequence, then the points of the check, then the title', () => {
    const records = [
      rec('x-incomplete-and-no-owner', { ...incomplete, ...noOwner }), // rule index 3, 2 failing
      rec('y-overdue', overdue), // rule index 0, 1 failing
      rec('z-owner-only', noOwner), // rule index 4
      rec('w-unlisted', { diagrams: [] }, 'ADR'), // no failing check: not listed
    ];
    expect(refs(run({ records }, 'adr', 'checks'))[0]).toBe(
      'adr:default/x-incomplete-and-no-owner',
    );
    expect(refs(run({ records }, 'adr', 'rules'))).toEqual([
      'adr:default/y-overdue',
      'adr:default/x-incomplete-and-no-owner',
      'adr:default/z-owner-only',
    ]);
  });

  it('T-MET-ATT-6 puts a failing record that meets no listed rule after the ones that do', () => {
    const cfg = {
      ...DEFAULT_ATTENTION,
      rules: { ...DEFAULT_ATTENTION.rules, adr: ['completeness'] },
    };
    const records = [rec('owner-only', noOwner), rec('incomplete', incomplete)];
    expect(refs(run({ records }, 'adr', 'rules', cfg))).toEqual([
      'adr:default/incomplete',
      'adr:default/owner-only',
    ]);
  });

  it('T-MET-ATT-6 breaks a tie within a rule by the points of that check, then title', () => {
    const cfg = {
      ...DEFAULT_ATTENTION,
      weights: DEFAULT_ATTENTION.weights,
    };
    const records = [
      rec('b-half', { completeness: 0.5 }), // completeness: 12.5
      rec('a-none', { completeness: 0 }), // 25
      rec('c-half', { completeness: 0.5 }),
    ];
    expect(refs(run({ records }, 'adr', 'rules', cfg))).toEqual([
      'adr:default/a-none',
      'adr:default/b-half',
      'adr:default/c-half',
    ]);
  });

  it('T-MET-ATT-2 uses the name when a record has no title, and the configured wording of the health checks', () => {
    const r = rec('untitled', incomplete);
    delete (r.metadata as { title?: string }).title;
    const out = attentionRows(
      { records: [r], repositories: [], components: [] },
      {
        kind: 'adr',
        rank: 'checks',
        cfg: DEFAULT_ATTENTION,
        weights: DEFAULT_WEIGHTS,
        staleProposalDays: 30,
        healthTexts: { completeness: { label: 'Fill it in' } },
        now: NOW,
      },
    );
    expect(out.items[0].title).toBe('untitled');
    expect(out.items[0].reasons[0].label).toBe('Fill it in');
  });
});

describe('attentionRows for components and services', () => {
  const components = [
    comp('payments', 'service'),
    comp('web', 'website'),
    comp('orders', 'service'),
    comp('legacy', 'service'), // no repository facts
    comp('healthy', 'service'),
    comp('quiet', 'website'), // facts, nothing known to fail
  ];
  const repositories = [
    repo('payments', { ci: false, stale: 2, firstReview: 10 }), // 30 + 10
    repo('web', { firstReview: 48, busFactor: 1 }), // 20 + 15
    repo('orders', { unreviewed: 40, release: 400 }), // 15 + 10
    repo('healthy', {
      ci: true,
      firstReview: 5,
      busFactor: 3,
      unreviewed: 0,
      release: 10,
    }),
    repo('quiet', {}),
  ];

  it('T-MET-ATT-2 splits components from services by type and lists only those with a failing check', () => {
    const svc = run({ components, repositories }, 'service', 'checks');
    expect(refs(svc)).toEqual([
      'component:default/payments',
      'component:default/orders',
    ]);
    expect(svc.items[0]).toMatchObject({
      kind: 'service',
      title: 'Component payments',
      failing: 2,
      score: 60,
    });
    const other = run({ components, repositories }, 'component', 'checks');
    expect(refs(other)).toEqual(['component:default/web']);
    expect(other.items[0].kind).toBe('component');
  });

  it('T-MET-ATT-4 fires each check just past its threshold and not at it', () => {
    const at = run(
      {
        components: [comp('r', 'service')],
        repositories: [
          repo('r', {
            firstReview: 24,
            unreviewed: 20,
            busFactor: 2,
            stale: 0,
            release: 180,
          }),
        ],
      },
      'service',
      'checks',
    );
    expect(at.items).toEqual([]);
    const past = run(
      {
        components: [comp('r', 'service')],
        repositories: [
          repo('r', {
            ci: false,
            firstReview: 25,
            unreviewed: 21,
            busFactor: 1,
            stale: 1,
            release: 181,
          }),
        ],
      },
      'service',
      'checks',
    );
    expect(past.items[0].reasons.map(r => r.id)).toEqual([
      'ciFailing',
      'slowFirstReview',
      'mergedWithoutReview',
      'lowBusFactor',
      'staleBranches',
      'noRecentRelease',
    ]);
    expect(past.items[0].reasons.map(r => r.points)).toEqual([
      30, 20, 15, 15, 10, 10,
    ]);
    expect(past.items[0].score).toBe(0);
    expect(past.items[0].reasons[1].detail).toMatch(/25/);
  });

  it('T-MET-ATT-4 reads the thresholds and weights from configuration', () => {
    const cfg = attentionFromConfig({
      thresholds: {
        reviewSlaHours: 100,
        minBusFactor: 1,
        maxStaleBranches: 5,
        maxMergedWithoutReviewPercent: 90,
        maxDaysSinceRelease: 1000,
      },
    });
    expect(
      run({ components, repositories }, 'service', 'checks', cfg).items.map(
        i => i.ref,
      ),
    ).toEqual(['component:default/payments']); // only the failing build is left
    expect(
      run({ components, repositories }, 'component', 'checks', cfg).items,
    ).toEqual([]);
    const heavy = attentionFromConfig({
      weights: { noRecentRelease: 60, mergedWithoutReview: 0 },
    });
    const byScore = run(
      { components, repositories },
      'service',
      'score',
      heavy,
    );
    expect(byScore.items.map(i => [i.ref, i.score])).toEqual([
      ['component:default/orders', 40],
      ['component:default/payments', 60],
    ]);
  });

  it('T-MET-ATT-3 ranks by score, lowest first, then failing checks, then title', () => {
    const out = run({ components, repositories }, 'service', 'score');
    expect(out.items.map(i => [i.ref, i.score])).toEqual([
      ['component:default/payments', 60],
      ['component:default/orders', 75],
    ]);
  });

  it('T-MET-ATT-2a counts every component of the kind it looked at, ranked or not, and only those the owner filter allows', () => {
    // payments, orders, healthy and legacy are services; legacy has no facts
    expect(
      run({ components, repositories }, 'service', 'checks').considered,
    ).toBe(4);
    expect(
      run({ components, repositories }, 'component', 'checks').considered,
    ).toBe(2);
    expect(
      run({ components: [], repositories }, 'service', 'checks'),
    ).toMatchObject({ considered: 0, total: 0 });
    expect(
      run(
        { components, repositories },
        'service',
        'checks',
        DEFAULT_ATTENTION,
        owner => owner === 'group:default/nobody',
      ).considered,
    ).toBe(0);
  });

  it('T-MET-ATT-5 counts a component without repository facts as unranked and never as a failure', () => {
    const out = run({ components, repositories }, 'service', 'checks');
    expect(out.unranked).toBe(1); // legacy
    expect(refs(out)).not.toContain('component:default/legacy');
    expect(
      run({ components, repositories }, 'component', 'checks').unranked,
    ).toBe(0);
    // a fact that could not be read is left out of the repository, and is not a failing check
    expect(
      run({ components, repositories }, 'component', 'checks').items.find(i =>
        i.ref.endsWith('quiet'),
      ),
    ).toBeUndefined();
  });

  it('T-MET-ATT-6 follows the repository rule sequence, default and configured', () => {
    const rules = run({ components, repositories }, 'service', 'rules');
    // ciFailing (payments) comes before mergedWithoutReview (orders)
    expect(refs(rules)).toEqual([
      'component:default/payments',
      'component:default/orders',
    ]);
    const cfg = attentionFromConfig({
      rules: { service: ['noRecentRelease', 'ciFailing'] },
    });
    expect(
      refs(run({ components, repositories }, 'service', 'rules', cfg)),
    ).toEqual(['component:default/orders', 'component:default/payments']);
  });

  it('T-MET-ATT-4 puts the configured wording in the reasons', () => {
    const cfg = attentionFromConfig({
      checks: { ciFailing: { label: 'Green builds', detail: 'Red on main' } },
    });
    const out = run({ components, repositories }, 'service', 'checks', cfg);
    expect(out.items[0].reasons[0]).toEqual({
      id: 'ciFailing',
      label: 'Green builds',
      detail: 'Red on main',
      points: 30,
    });
  });

  it('T-MET-ATT-2 narrows to the owners the filter allows, and counts only those as unranked', () => {
    const owned = [
      comp('payments', 'service', 'group:default/a'),
      comp('orders', 'service', 'group:default/b'),
      comp('legacy', 'service', 'group:default/a'),
      { ref: 'component:default/ownerless', title: 'x', type: 'service' },
    ];
    const repos = [
      repo('payments', { ci: false }, 'group:default/a'),
      repo('orders', { ci: false }, 'group:default/b'),
    ];
    const out = run(
      { components: owned, repositories: repos },
      'service',
      'checks',
      DEFAULT_ATTENTION,
      owner => owner === 'group:default/a',
    );
    expect(refs(out)).toEqual(['component:default/payments']);
    expect(out.unranked).toBe(1);
  });

  it('T-MET-ATT-5 treats a component of no type as a component', () => {
    const out = run(
      {
        components: [{ ref: 'component:default/x', title: 'X' }],
        repositories: [repo('x', { ci: false })],
      },
      'component',
      'checks',
    );
    expect(refs(out)).toEqual(['component:default/x']);
  });

  it('T-MET-ATT-5 reads a repository in another namespace as that namespace', () => {
    const r = repo('x', { ci: false });
    r.metadata.namespace = 'other';
    const out = run(
      {
        components: [{ ref: 'component:other/x', title: 'X', type: 'service' }],
        repositories: [r],
      },
      'service',
      'checks',
    );
    expect(refs(out)).toEqual(['component:other/x']);
  });
});
