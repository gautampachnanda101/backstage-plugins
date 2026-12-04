import type {
  DecisionRecordEntity,
  DecisionRecordSpec,
} from '@backstage-community/plugin-decision-records-common';
import { ALL_UNITS, computeMetrics } from './computeMetrics';

const NOW = new Date('2026-12-01T00:00:00Z');
const ago = (days: number) =>
  new Date(NOW.getTime() - days * 86_400_000).toISOString();

function rec(
  name: string,
  kind: 'ADR' | 'RFC',
  spec: Partial<DecisionRecordSpec>,
): DecisionRecordEntity {
  return {
    apiVersion: 'decisions.backstage.io/v1alpha1',
    kind,
    metadata: { name },
    spec: {
      status: 'accepted',
      statusCategory: 'accepted',
      lifecycle: 'l',
      owner: 'group:default/t',
      template: 'madr',
      completeness: 1,
      diagrams: [],
      scope: 's',
      location: 'central',
      ...spec,
    },
  };
}
const pr = (
  n: number,
  openedAt: string,
  mergedAt: string | undefined,
  approvals: number,
  comments = 0,
) => ({
  number: n,
  url: 'u',
  state: (mergedAt ? 'merged' : 'open') as 'merged' | 'open',
  title: 't',
  openedAt,
  mergedAt,
  approvals,
  commentCount: comments,
  reviewThreads: 0,
  resolvedThreads: 0,
  participants: 2,
});
const act = (prs: ReturnType<typeof pr>[], lastCommitAt?: string) => ({
  collectedAt: ago(0),
  commitCount: 2,
  lastCommitAt,
  prs,
  branches: [],
});

// Fixture world (expected numbers computed by hand in the comments below)
const units = [
  { id: 'fin', name: 'Fintech', type: 'org' as const },
  { id: 'pay', name: 'Payments', type: 'sub-org' as const, parentId: 'fin' },
  { id: 'core', name: 'Core', type: 'org' as const },
];
const components = [
  { ref: 'component:default/c1', owner: 'group:default/pay' },
  { ref: 'component:default/c2', owner: 'group:default/pay' },
  { ref: 'component:default/c3', owner: 'group:default/core' },
  { ref: 'component:default/c4', owner: 'group:default/nobody' },
];
const records = [
  rec('a1', 'ADR', {
    org: 'group:default/pay',
    date: '2026-10-05',
    decisionFor: ['component:default/c1'],
    implementsRfc: 'rfc:default/r1',
    template: 'madr',
    activity: act(
      [pr(1, '2026-10-01T00:00:00Z', '2026-10-05T00:00:00Z', 1, 3)],
      ago(60),
    ),
  }), // 100, 4 days
  rec('a2', 'ADR', {
    org: 'group:default/pay',
    date: '2026-10-20',
    statusCategory: 'open',
    status: 'proposed',
    completeness: 0.8,
    activity: act([], ago(60)),
  }), // 100-5-5-15 = 75
  rec('r1', 'RFC', {
    org: 'group:default/fin',
    date: '2026-09-15',
    template: 'rfc',
    warnings: [{ code: 'BROKEN_LINK', message: 'x' }],
  }), // 95
  rec('a3', 'ADR', {
    org: 'group:default/core',
    date: '2026-11-12',
    decisionFor: ['component:default/c3'],
    activity: act(
      [pr(2, '2026-11-10T00:00:00Z', '2026-11-12T00:00:00Z', 0)],
      ago(19),
    ),
  }), // 90, 2 days
  rec('a4', 'ADR', { decisionFor: [] }), // no org: only in __all__ ; 95
];

describe('computeMetrics', () => {
  const m = computeMetrics({ records, units, components, now: NOW });

  it('T-MET-D-1 dashboard KPIs for a unit include its sub-orgs (MET-D-1 … MET-D-10)', () => {
    const fin = m.units.fin.kpis;
    expect(fin.records).toBe(3); // a1 a2 r1
    expect(fin.averageHealth).toBe(90); // (100+75+95)/3
    expect(fin.openProposals).toBe(1);
    expect(fin.staleProposals).toBe(1);
    expect(fin.mergedWithoutReview).toBe(0);
    expect(fin.medianDaysToDecision).toBe(4);
    expect(fin.componentsOwned).toBe(2);
    expect(fin.componentsWithAdr).toBe(1); // c1 only
    expect(fin.coverage).toBe(50);
    expect(fin.rfcToAdr).toBe(100); // r1 accepted, implemented by a1
    expect(m.units.fin.statusByCategory).toEqual({ accepted: 2, open: 1 });
    expect(m.units.fin.monthly).toEqual([
      { month: '2026-09', adr: 0, rfc: 1 },
      { month: '2026-10', adr: 2, rfc: 0 },
    ]);
    expect(m.units.fin.git).toEqual({ openPrs: 0, reviewComments: 3 });
    expect(m.units.fin.issues).toEqual({ BROKEN_LINK: 1 });
  });

  it('T-MET-D-2 a sub-org rolls up into its parent without double counting', () => {
    expect(m.units.pay.kpis.records).toBe(2);
    expect(m.units.core.kpis.records).toBe(1);
    expect(m.units.fin.kpis.records).toBe(m.units.pay.kpis.records + 1);
    expect(m.units[ALL_UNITS].kpis.records).toBe(5);
  });

  it('company-wide figures count unattributed records and components', () => {
    const all = m.units[ALL_UNITS].kpis;
    expect(all.componentsOwned).toBe(4);
    expect(all.componentsWithAdr).toBe(2);
    expect(all.coverage).toBe(50);
    expect(all.mergedWithoutReview).toBe(1);
    expect(all.medianDaysToDecision).toBe(3); // median of 4 and 2
    expect(all.averageHealth).toBe(91); // (100+75+95+90+95)/5 = 91
  });

  it('reports null rather than 0 when a ratio has no denominator', () => {
    const empty = computeMetrics({
      records: [],
      units,
      components: [],
      now: NOW,
    }).units[ALL_UNITS].kpis;
    expect(empty).toMatchObject({
      records: 0,
      averageHealth: null,
      coverage: null,
      medianDaysToDecision: null,
      rfcToAdr: null,
    });
  });

  it('T-MET-A-1 adoption rows per child unit, template mix and cross-unit link matrix (MET-A-1 … MET-A-3)', () => {
    const rows = m.adoption.rows.fin;
    expect(rows).toEqual([
      {
        unit: 'pay',
        records: 2,
        coverage: 50,
        medianDaysToDecision: 4,
        commentsPerRecord: 1.5,
        mergedWithoutReview: 0,
        averageHealth: 88,
      },
    ]);
    expect(m.adoption.rows[ALL_UNITS].map(r => r.unit)).toEqual([
      'fin',
      'core',
    ]);
    expect(m.adoption.templateMix).toEqual({ madr: 4, rfc: 1 });
    expect(m.adoption.lifecycleMix).toEqual({ l: 5 });
    expect(m.adoption.matrix).toEqual([{ from: 'pay', to: 'fin', count: 1 }]);
  });

  it('T-MET-S-1 exposes a per-record health index for pagination and issue lists (BE-MET-4)', () => {
    expect(m.records.map(r => [r.ref, r.health.score])).toEqual([
      ['adr:default/a1', 100],
      ['adr:default/a2', 75],
      ['rfc:default/r1', 95],
      ['adr:default/a3', 90],
      ['adr:default/a4', 95],
    ]);
    expect(m.records[0].unit).toBe('pay');
    expect(m.records[4].unit).toBeUndefined();
  });

  it('ignores records whose org is not a known unit, and falls back to PR timing from the first commit date for monthly', () => {
    const r = computeMetrics({
      records: [
        rec('x', 'ADR', {
          org: 'group:default/ghost',
          activity: {
            ...act([], undefined),
            firstCommitAt: '2026-05-03T00:00:00Z',
          },
        }),
        rec('y', 'ADR', {}),
      ],
      units,
      components: [],
      now: NOW,
    });
    expect(r.units.fin.kpis.records).toBe(0);
    expect(r.units[ALL_UNITS].monthly).toEqual([
      { month: '2026-05', adr: 1, rfc: 0 },
    ]);
  });

  it('counts open PRs and stays within one pass for many records', () => {
    const many = Array.from({ length: 5000 }, (_, i) =>
      rec(`m${i}`, 'ADR', {
        org: 'group:default/pay',
        activity: act([pr(i, ago(3), undefined, 0)], ago(1)),
      }),
    );
    const t = Date.now();
    const r = computeMetrics({ records: many, units, components, now: NOW });
    expect(Date.now() - t).toBeLessThan(2000);
    expect(r.units.fin.git.openPrs).toBe(5000);
  });

  it('breaks cycles in a malformed org tree instead of looping', () => {
    const cyc = [
      { id: 'a', name: 'A', type: 'org' as const, parentId: 'b' },
      { id: 'b', name: 'B', type: 'org' as const, parentId: 'a' },
    ];
    const r = computeMetrics({
      records: [rec('z', 'ADR', { org: 'group:default/a' })],
      units: cyc,
      components: [],
      now: NOW,
    });
    expect(r.units.a.kpis.records).toBe(1);
    expect(r.units.b.kpis.records).toBe(1);
  });

  it('uses the latest merged PR for decision time, counts only implemented accepted/retired RFCs, and handles ownerless components and repeated links', () => {
    const two = rec('p', 'ADR', {
      org: 'group:default/pay',
      activity: act([
        pr(1, '2026-01-01T00:00:00Z', '2026-01-03T00:00:00Z', 1),
        pr(2, '2026-02-01T00:00:00Z', '2026-02-11T00:00:00Z', 1),
      ]),
    });
    const retired = rec('old', 'RFC', {
      org: 'group:default/pay',
      statusCategory: 'retired',
    });
    const draft = rec('wip', 'RFC', {
      org: 'group:default/pay',
      statusCategory: 'open',
    });
    const l1 = rec('l1', 'ADR', {
      org: 'group:default/pay',
      relatesTo: ['adr:default/l2', 'adr:default/missing'],
    });
    const l2 = rec('l2', 'ADR', { org: 'group:default/pay' });
    const l3 = rec('l3', 'ADR', {
      org: 'group:default/core',
      relatesTo: ['adr:default/l2'],
    });
    const l4 = rec('l4', 'ADR', {
      org: 'group:default/core',
      relatesTo: ['adr:default/l2'],
    });
    const r = computeMetrics({
      records: [two, retired, draft, l1, l2, l3, l4],
      units,
      components: [{ ref: 'component:default/orphan' }],
      now: NOW,
    });
    expect(r.units.pay.kpis.medianDaysToDecision).toBe(10);
    expect(r.units.pay.kpis.rfcToAdr).toBe(0);
    expect(r.units[ALL_UNITS].kpis.componentsOwned).toBe(1);
    expect(r.adoption.matrix).toEqual([{ from: 'core', to: 'pay', count: 2 }]);
  });
});
