import type { TextOverrides } from './texts';
import type {
  DecisionRecordEntity,
  StatusCategory,
} from '@gpachnanda/plugin-decision-records-common';
import type { OrgUnit } from '@gpachnanda/plugin-decision-records-node';
import {
  DEFAULT_WEIGHTS,
  Health,
  HealthWeights,
  computeHealth,
} from './computeHealth';

/** Key of the company-wide rollup. */
export const ALL_UNITS = '__all__';

export interface MetricComponent {
  ref: string;
  owner?: string;
}

export interface MetricsInput {
  records: DecisionRecordEntity[];
  units: Array<Pick<OrgUnit, 'id' | 'name' | 'type' | 'parentId'>>;
  components: MetricComponent[];
  now: Date;
  weights?: HealthWeights;
  staleProposalDays?: number;
  /** replacement wording for the health checks (MET-TXT-1) */
  healthTexts?: TextOverrides;
}

export interface Kpis {
  records: number;
  averageHealth: number | null;
  openProposals: number;
  staleProposals: number;
  mergedWithoutReview: number;
  medianDaysToDecision: number | null;
  componentsOwned: number;
  componentsWithAdr: number;
  coverage: number | null;
  rfcToAdr: number | null;
}

export interface UnitMetrics {
  kpis: Kpis;
  statusByCategory: Partial<Record<StatusCategory, number>>;
  monthly: Array<{ month: string; adr: number; rfc: number }>;
  git: { openPrs: number; reviewComments: number };
  issues: Record<string, number>;
}

export interface AdoptionRow {
  unit: string;
  records: number;
  coverage: number | null;
  medianDaysToDecision: number | null;
  commentsPerRecord: number | null;
  mergedWithoutReview: number;
  averageHealth: number | null;
}

export interface RecordHealth {
  ref: string;
  kind: string;
  title: string;
  unit?: string;
  health: Health;
}

export interface Metrics {
  units: Record<string, UnitMetrics>;
  adoption: {
    rows: Record<string, AdoptionRow[]>;
    templateMix: Record<string, number>;
    lifecycleMix: Record<string, number>;
    matrix: Array<{ from: string; to: string; count: number }>;
  };
  records: RecordHealth[];
}

const DAY_MS = 86_400_000;
const nameOf = (ref: string) => ref.slice(ref.lastIndexOf('/') + 1);
const refOf = (r: DecisionRecordEntity) =>
  `${r.kind.toLowerCase()}:default/${r.metadata.name}`;
const pct = (n: number, d: number) =>
  d === 0 ? null : Math.round((n / d) * 100);

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** Days between the opening and the merge of the PR that accepted the record (MET-D-3 fallback path). */
function daysToDecision(r: DecisionRecordEntity): number | null {
  if (r.spec.statusCategory !== 'accepted') return null;
  const merged = (r.spec.activity?.prs ?? [])
    .filter(p => p.mergedAt)
    .sort((a, b) => Date.parse(b.mergedAt!) - Date.parse(a.mergedAt!))[0];
  return merged
    ? (Date.parse(merged.mergedAt!) - Date.parse(merged.openedAt)) / DAY_MS
    : null;
}

function monthOf(r: DecisionRecordEntity): string | undefined {
  const d = r.spec.date ?? r.spec.activity?.firstCommitAt;
  return d ? d.slice(0, 7) : undefined;
}

interface Item {
  r: DecisionRecordEntity;
  unit?: string;
  health: Health;
}

function unitMetrics(
  items: Item[],
  owned: string[],
  withAdr: Set<string>,
  implemented: Set<string>,
  stale: Set<Item>,
): UnitMetrics {
  const statusByCategory: UnitMetrics['statusByCategory'] = {};
  const months = new Map<string, { adr: number; rfc: number }>();
  const issues: Record<string, number> = {};
  let openPrs = 0;
  let reviewComments = 0;
  let mwr = 0;
  let open = 0;
  let accRfc = 0;
  let accRfcDone = 0;
  const days: number[] = [];
  for (const it of items) {
    const s = it.r.spec;
    statusByCategory[s.statusCategory] =
      (statusByCategory[s.statusCategory] ?? 0) + 1;
    if (s.statusCategory === 'open') open++;
    const m = monthOf(it.r);
    if (m) {
      const slot = months.get(m) ?? { adr: 0, rfc: 0 };
      slot[it.r.kind === 'ADR' ? 'adr' : 'rfc']++;
      months.set(m, slot);
    }
    for (const w of s.warnings ?? [])
      issues[w.code] = (issues[w.code] ?? 0) + 1;
    for (const p of s.activity?.prs ?? []) {
      if (p.state === 'open') openPrs++;
      reviewComments += p.commentCount;
    }
    if (
      it.health.checks.find(c => c.id === 'merged-without-review' && !c.passed)
    )
      mwr++;
    const d = daysToDecision(it.r);
    if (d !== null) days.push(d);
    if (
      it.r.kind === 'RFC' &&
      (s.statusCategory === 'accepted' || s.statusCategory === 'retired')
    ) {
      accRfc++;
      if (implemented.has(refOf(it.r))) accRfcDone++;
    }
  }
  const withOwned = owned.filter(c => withAdr.has(c)).length;
  return {
    kpis: {
      records: items.length,
      averageHealth: items.length
        ? Math.round(
            items.reduce((a, i) => a + i.health.score, 0) / items.length,
          )
        : null,
      openProposals: open,
      staleProposals: items.filter(i => stale.has(i)).length,
      mergedWithoutReview: mwr,
      medianDaysToDecision: median(days),
      componentsOwned: owned.length,
      componentsWithAdr: withOwned,
      coverage: pct(withOwned, owned.length),
      rfcToAdr: pct(accRfcDone, accRfc),
    },
    statusByCategory,
    monthly: [...months.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, v]) => ({ month, ...v })),
    git: { openPrs, reviewComments },
    issues,
  };
}

/**
 * Computes every unit in one pass over the records (SPEC-09 MET-S-2): each record is attributed to its unit and
 * all of that unit's ancestors. Pure; callers cache the result.
 */
export function computeMetrics(input: MetricsInput): Metrics {
  const { now, units, components } = input;
  const weights = input.weights ?? DEFAULT_WEIGHTS;
  const parent = new Map(units.map(u => [u.id, u.parentId]));
  const ancestry = (id: string): string[] => {
    const out: string[] = [];
    const seen = new Set<string>();
    for (
      let cur: string | undefined = id;
      cur && parent.has(cur) && !seen.has(cur);
      cur = parent.get(cur)
    ) {
      seen.add(cur);
      out.push(cur);
    }
    return out;
  };

  const items: Item[] = input.records.map(r => {
    const org = r.spec.org ? nameOf(r.spec.org) : undefined;
    return {
      r,
      unit: org && parent.has(org) ? org : undefined,
      health: computeHealth(
        r,
        now,
        weights,
        input.staleProposalDays,
        input.healthTexts,
      ),
    };
  });
  const stale = new Set(
    items.filter(i =>
      i.health.checks.find(c => c.id === 'stale-open' && !c.passed),
    ),
  );

  const withAdr = new Set<string>();
  const implemented = new Set<string>();
  for (const { r } of items) {
    if (
      r.kind === 'ADR' &&
      (r.spec.statusCategory === 'accepted' || r.spec.statusCategory === 'open')
    ) {
      for (const c of r.spec.decisionFor ?? []) withAdr.add(c);
    }
    if (r.spec.implementsRfc) implemented.add(r.spec.implementsRfc);
  }

  const itemsByUnit = new Map<string, Item[]>([[ALL_UNITS, items]]);
  for (const it of items) {
    for (const id of it.unit ? ancestry(it.unit) : [])
      itemsByUnit.set(id, [...(itemsByUnit.get(id) ?? []), it]);
  }
  const ownedByUnit = new Map<string, string[]>([
    [ALL_UNITS, components.map(c => c.ref)],
  ]);
  for (const c of components) {
    const owner = c.owner ? nameOf(c.owner) : undefined;
    for (const id of owner && parent.has(owner) ? ancestry(owner) : [])
      ownedByUnit.set(id, [...(ownedByUnit.get(id) ?? []), c.ref]);
  }

  const out: Record<string, UnitMetrics> = {};
  for (const id of [ALL_UNITS, ...units.map(u => u.id)]) {
    out[id] = unitMetrics(
      itemsByUnit.get(id) ?? [],
      ownedByUnit.get(id) ?? [],
      withAdr,
      implemented,
      stale,
    );
  }

  const rows: Record<string, AdoptionRow[]> = { [ALL_UNITS]: [] };
  for (const u of units) {
    const key = u.parentId && parent.has(u.parentId) ? u.parentId : ALL_UNITS;
    const its = itemsByUnit.get(u.id) ?? [];
    const k = out[u.id].kpis;
    const comments = its.reduce(
      (a, i) =>
        a +
        (i.r.spec.activity?.prs ?? []).reduce((b, p) => b + p.commentCount, 0),
      0,
    );
    (rows[key] ??= []).push({
      unit: u.id,
      records: k.records,
      coverage: k.coverage,
      medianDaysToDecision: k.medianDaysToDecision,
      commentsPerRecord: its.length ? comments / its.length : null,
      mergedWithoutReview: k.mergedWithoutReview,
      averageHealth: k.averageHealth,
    });
  }

  const templateMix: Record<string, number> = {};
  const lifecycleMix: Record<string, number> = {};
  const unitOfRef = new Map(items.map(i => [refOf(i.r), i.unit]));
  const matrix = new Map<string, number>();
  for (const { r, unit } of items) {
    templateMix[r.spec.template] = (templateMix[r.spec.template] ?? 0) + 1;
    lifecycleMix[r.spec.lifecycle] = (lifecycleMix[r.spec.lifecycle] ?? 0) + 1;
    const targets = [
      ...(r.spec.relatesTo ?? []),
      ...(r.spec.implementsRfc ? [r.spec.implementsRfc] : []),
    ];
    for (const t of targets) {
      const to = unitOfRef.get(t);
      if (unit && to && unit !== to)
        matrix.set(
          `${unit}\u0000${to}`,
          (matrix.get(`${unit}\u0000${to}`) ?? 0) + 1,
        );
    }
  }

  return {
    units: out,
    adoption: {
      rows,
      templateMix,
      lifecycleMix,
      matrix: [...matrix.entries()].map(([k, count]) => {
        const [from, to] = k.split('\u0000');
        return { from, to, count };
      }),
    },
    records: items.map(i => ({
      ref: refOf(i.r),
      kind: i.r.kind,
      title: i.r.metadata.title ?? i.r.metadata.name,
      unit: i.unit,
      health: i.health,
    })),
  };
}
