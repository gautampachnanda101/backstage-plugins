import { InputError } from '@backstage/errors';
import { z } from 'zod';
import type { DecisionRecordEntity } from '@gpachnanda/plugin-decision-records-common';
import { recordEngagement } from './engagement';
import { edgesOf } from './links';
import { SlaConfig, limitsFor } from './sla';

const FACTORS = [
  'reach',
  'adoption',
  'implementation',
  'durability',
  'engagement',
  'timeliness',
  'reviewed',
] as const;
type FactorId = (typeof FACTORS)[number];

/** `decisionRecords.metrics.impact` (MET-IMP-1, MET-IMP-2). */
export interface ImpactConfig {
  weights: Record<FactorId, number>;
  reachCap: number;
  adoptionCap: number;
  durabilityDays: number;
  engagementCap: number;
}

export const DEFAULT_IMPACT: ImpactConfig = {
  weights: {
    reach: 25,
    adoption: 20,
    implementation: 15,
    durability: 15,
    engagement: 10,
    timeliness: 10,
    reviewed: 5,
  },
  reachCap: 5,
  adoptionCap: 5,
  durabilityDays: 365,
  engagementCap: 5,
};

/** Validates `decisionRecords.metrics.impact`; the weights, with the defaults filled in, must add up to 100. */
export function impactFromConfig(raw: unknown): ImpactConfig {
  if (raw === undefined) return DEFAULT_IMPACT;
  const cap = z.number().positive().optional();
  const weight = z.number().min(0).max(100).optional();
  const parsed = z
    .object({
      weights: z
        .object({
          reach: weight,
          adoption: weight,
          implementation: weight,
          durability: weight,
          engagement: weight,
          timeliness: weight,
          reviewed: weight,
        })
        .strict()
        .optional(),
      reachCap: cap,
      adoptionCap: cap,
      durabilityDays: cap,
      engagementCap: cap,
    })
    .strict()
    .safeParse(raw);
  if (!parsed.success) {
    throw new InputError(
      `decisionRecords.metrics.impact is not valid: ${parsed.error.issues[0].message}`,
    );
  }
  const weights = { ...DEFAULT_IMPACT.weights, ...parsed.data.weights };
  const sum = Object.values(weights).reduce((a, b) => a + b, 0);
  if (sum !== 100) {
    throw new InputError(
      `decisionRecords.metrics.impact.weights must add up to 100, and add up to ${sum}`,
    );
  }
  return { ...DEFAULT_IMPACT, ...parsed.data, weights } as ImpactConfig;
}

export interface ImpactFactor {
  id: FactorId;
  label: string;
  /** 0 to 1 */
  value: number;
  points: number;
  maxPoints: number;
  detail: string;
}

export type ImpactBand = 'high' | 'typical' | 'low' | 'not-enough-data';

export interface ImpactRow {
  ref: string;
  kind: string;
  title: string;
  unit?: string;
  score: number;
  factors: ImpactFactor[];
  percentile: number;
  band: ImpactBand;
}

const DAY_MS = 86_400_000;
const MIN_FOR_BAND = 10;
const nameOf = (ref: string) => ref.slice(ref.lastIndexOf('/') + 1);
const refOf = (r: DecisionRecordEntity) =>
  `${r.kind.toLowerCase()}:default/${r.metadata.name}`;
const scale = (n: number, cap: number) => Math.min(n, cap) / cap;
const round = (n: number, places: number) => {
  const m = 10 ** places;
  return Math.round(n * m) / m;
};

/**
 * An indicator of how useful and influential each decision has been, from its links, git history and review practice,
 * with every part of the score shown (MET-IMP-1..4). It scores all the records given and ranks each kind on its own.
 */
export function impactRows(
  records: DecisionRecordEntity[],
  cfg: ImpactConfig,
  sla: SlaConfig,
  now: Date,
): ImpactRow[] {
  const known = new Set(records.map(refOf));
  const edges = edgesOf(records);
  const decidedFor = new Map<string, Set<string>>();
  const referredBy = new Map<string, Set<string>>();
  const implemented = new Set<string>();
  for (const e of edges) {
    if (e.rel === 'decisionFor') {
      decidedFor.set(e.from, (decidedFor.get(e.from) ?? new Set()).add(e.to));
    }
    if (known.has(e.from) && e.from !== e.to) {
      referredBy.set(e.to, (referredBy.get(e.to) ?? new Set()).add(e.from));
    }
    if (e.rel === 'implements') implemented.add(e.to);
  }
  const ctx = { showLogins: false, users: new Map<string, string>() };

  const scored = records.map(r => {
    const ref = refOf(r);
    const prs = r.spec.activity?.prs ?? [];
    const merged = prs
      .filter(p => p.state === 'merged' && p.mergedAt)
      .sort((a, b) => Date.parse(b.mergedAt!) - Date.parse(a.mergedAt!));
    const unit = r.spec.org ? nameOf(r.spec.org) : undefined;
    const decisionDays = limitsFor(sla, unit, r.kind).decisionDays;

    const things = decidedFor.get(ref)?.size ?? 0;
    const referrers = referredBy.get(ref)?.size ?? 0;
    const participants = recordEngagement(r, ctx).participants;
    const since = r.spec.date ?? r.spec.activity?.firstCommitAt;
    const standing =
      r.spec.statusCategory === 'accepted' &&
      !r.spec.supersededBy?.length &&
      since !== undefined
        ? Math.max(0, (now.getTime() - Date.parse(since)) / DAY_MS)
        : 0;
    const implementation =
      r.kind === 'RFC'
        ? implemented.has(ref)
        : r.spec.implementsRfc !== undefined && merged.length > 0;
    const days = merged.length
      ? (Date.parse(merged[0].mergedAt!) - Date.parse(merged[0].openedAt)) /
        DAY_MS
      : undefined;

    const raw: Record<
      FactorId,
      { value: number; label: string; detail: string }
    > = {
      reach: {
        value: scale(things + referrers, cfg.reachCap),
        label: 'Reach',
        detail: `Decides for ${things} thing${
          things === 1 ? '' : 's'
        } and ${referrers} record${
          referrers === 1 ? ' refers' : 's refer'
        } to it; the most points at ${cfg.reachCap}.`,
      },
      adoption: {
        value: scale(referrers, cfg.adoptionCap),
        label: 'Adoption',
        detail: `${referrers} other record${
          referrers === 1 ? ' links' : 's link'
        } to it; the most points at ${cfg.adoptionCap}.`,
      },
      implementation: {
        value: implementation ? 1 : 0,
        label: 'Implementation',
        detail: implementation
          ? 'It has been carried out.'
          : 'No ADR carries it out, or no pull request has been merged for it.',
      },
      durability: {
        value: scale(standing, cfg.durabilityDays),
        label: 'Durability',
        detail: `Accepted and not superseded for ${Math.floor(
          standing,
        )} days; the most points at ${cfg.durabilityDays} days.`,
      },
      engagement: {
        value: scale(participants, cfg.engagementCap),
        label: 'Engagement',
        detail: `${participants} ${
          participants === 1 ? 'person' : 'people'
        } took part; the most points at ${cfg.engagementCap}.`,
      },
      timeliness: {
        value: days !== undefined && days <= decisionDays ? 1 : 0,
        label: 'Timeliness',
        detail:
          days === undefined
            ? 'No merged pull request yet.'
            : `Decided in ${Math.round(
                days,
              )} days; the limit is ${decisionDays}.`,
      },
      reviewed: {
        value: merged.length && merged[0].approvals > 0 ? 1 : 0,
        label: 'Reviewed before merge',
        detail:
          merged.length && merged[0].approvals > 0
            ? 'The latest merged pull request was approved.'
            : 'The latest merged pull request had no approval, or none was merged.',
      },
    };
    const factors: ImpactFactor[] = FACTORS.map(id => ({
      id,
      label: raw[id].label,
      value: round(raw[id].value, 2),
      points: round(raw[id].value * cfg.weights[id], 1),
      maxPoints: cfg.weights[id],
      detail: raw[id].detail,
    }));
    return {
      ref,
      kind: r.kind,
      title: r.metadata.title ?? r.metadata.name,
      ...(unit ? { unit } : {}),
      score: round(
        factors.reduce((n, f) => n + f.points, 0),
        1,
      ),
      factors,
    };
  });

  const byKind = new Map<string, number[]>();
  for (const s of scored)
    byKind.set(s.kind, [...(byKind.get(s.kind) ?? []), s.score]);
  return scored
    .map(s => {
      const peers = byKind.get(s.kind)!;
      const below = peers.filter(x => x < s.score).length;
      const same = peers.filter(x => x === s.score).length;
      const percentile = Math.round(((below + same / 2) / peers.length) * 100);
      let band: ImpactBand = 'typical';
      if (peers.length < MIN_FOR_BAND) band = 'not-enough-data';
      else if (percentile >= 90) band = 'high';
      else if (percentile <= 10) band = 'low';
      return { ...s, percentile, band };
    })
    .sort((a, b) => b.score - a.score || a.ref.localeCompare(b.ref));
}
