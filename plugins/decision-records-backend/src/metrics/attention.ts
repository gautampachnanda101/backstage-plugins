import { InputError } from '@backstage/errors';
import { z } from 'zod';
import type {
  DecisionRecordEntity,
  RepositoryInsights,
  RepositoryInsightsEntity,
} from '@gpachnanda/plugin-decision-records-common';
import {
  computeHealth,
  HEALTH_CHECK_IDS,
  type HealthWeights,
} from './computeHealth';
import {
  fill,
  overridesFromConfig,
  type TextOverride,
  type TextOverrides,
} from './texts';

/** The four lists of "fix these first" (MET-ATT-1). */
export const ATTENTION_KINDS = ['adr', 'rfc', 'component', 'service'] as const;
export type AttentionKind = (typeof ATTENTION_KINDS)[number];

/** The three ways to rank (ADR029). */
export const ATTENTION_RANKS = ['checks', 'score', 'rules'] as const;
export type AttentionRank = (typeof ATTENTION_RANKS)[number];

/** The checks of a repository, also the names in the wording settings and the rule lists (MET-ATT-5). */
const REPOSITORY_CHECK_IDS = [
  'ciFailing',
  'slowFirstReview',
  'mergedWithoutReview',
  'lowBusFactor',
  'staleBranches',
  'noRecentRelease',
] as const;
type RepositoryCheckId = (typeof REPOSITORY_CHECK_IDS)[number];

/** `decisionRecords.metrics.attention` (MET-ATT-4, MET-ATT-5, MET-ATT-7). */
export interface AttentionConfig {
  rank: AttentionRank;
  /** the deduction from 100 of each failing repository check */
  weights: Record<RepositoryCheckId, number>;
  thresholds: {
    reviewSlaHours: number;
    maxMergedWithoutReviewPercent: number;
    minBusFactor: number;
    maxStaleBranches: number;
    maxDaysSinceRelease: number;
  };
  /** the order of the rules of `rank=rules`, per kind */
  rules: Record<AttentionKind, string[]>;
  /** replacement wording of the repository checks (MET-TXT-1) */
  texts: TextOverrides;
}

const REPOSITORY_RULES = [
  'ciFailing',
  'mergedWithoutReview',
  'slowFirstReview',
  'lowBusFactor',
  'staleBranches',
  'noRecentRelease',
];

const RECORD_RULES = [
  'review-overdue',
  'stale-open',
  'merged-without-review',
  'completeness',
  'missing-owner',
];

export const DEFAULT_ATTENTION: AttentionConfig = {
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
  rules: {
    adr: RECORD_RULES,
    rfc: RECORD_RULES,
    component: REPOSITORY_RULES,
    service: REPOSITORY_RULES,
  },
  texts: {},
};

const PATH = 'decisionRecords.metrics.attention';

/** Validates `decisionRecords.metrics.attention`; what is not set keeps its default (MET-ATT-8). */
export function attentionFromConfig(raw: unknown): AttentionConfig {
  if (raw === undefined) return DEFAULT_ATTENTION;
  const weight = z.number().min(0).max(100).optional();
  const limit = z.number().min(0).optional();
  const list = z.array(z.string()).optional();
  const parsed = z
    .object({
      rank: z.enum(ATTENTION_RANKS).optional(),
      weights: z
        .object(
          Object.fromEntries(REPOSITORY_CHECK_IDS.map(id => [id, weight])),
        )
        .strict()
        .optional(),
      thresholds: z
        .object({
          reviewSlaHours: limit,
          maxMergedWithoutReviewPercent: limit,
          minBusFactor: limit,
          maxStaleBranches: limit,
          maxDaysSinceRelease: limit,
        })
        .strict()
        .optional(),
      rules: z
        .object({ adr: list, rfc: list, component: list, service: list })
        .strict()
        .optional(),
      checks: z.unknown().optional(),
    })
    .strict()
    .safeParse(raw);
  if (!parsed.success) {
    throw new InputError(
      `${PATH} is not valid: ${parsed.error.issues[0].message}`,
    );
  }
  const rules = { ...DEFAULT_ATTENTION.rules, ...parsed.data.rules } as Record<
    AttentionKind,
    string[]
  >;
  for (const kind of ATTENTION_KINDS) {
    const known: readonly string[] =
      kind === 'adr' || kind === 'rfc'
        ? HEALTH_CHECK_IDS
        : REPOSITORY_CHECK_IDS;
    const ids = rules[kind];
    const bad = ids.find(
      (id, i) => !known.includes(id) || ids.indexOf(id) !== i,
    );
    if (bad !== undefined) {
      throw new InputError(
        `${PATH}.rules.${kind} is not valid: "${bad}" is repeated or is not one of ${known.join(
          ', ',
        )}`,
      );
    }
  }
  return {
    rank: parsed.data.rank ?? DEFAULT_ATTENTION.rank,
    weights: { ...DEFAULT_ATTENTION.weights, ...parsed.data.weights },
    thresholds: { ...DEFAULT_ATTENTION.thresholds, ...parsed.data.thresholds },
    rules,
    texts: overridesFromConfig(
      parsed.data.checks,
      `${PATH}.checks`,
      REPOSITORY_CHECK_IDS,
      false,
    ),
  };
}

/** A component as the ranking needs it: the type tells a service from the rest. */
export interface AttentionComponent {
  ref: string;
  title: string;
  type?: string;
  owner?: string;
}

export interface AttentionInput {
  records: DecisionRecordEntity[];
  repositories: RepositoryInsightsEntity[];
  components: AttentionComponent[];
}

export interface AttentionOptions {
  kind: AttentionKind;
  rank: AttentionRank;
  cfg: AttentionConfig;
  weights: HealthWeights;
  staleProposalDays?: number;
  /** the wording of the health checks (MET-TXT-1), which the record reasons keep */
  healthTexts?: TextOverrides;
  now: Date;
  /** limits the components to the owners of an organisation unit (MET-ATT-1) */
  ownerFilter?: (owner?: string) => boolean;
}

export interface AttentionReason {
  id: string;
  label: string;
  detail: string;
  points: number;
}

export interface AttentionItem {
  ref: string;
  kind: AttentionKind;
  title: string;
  /** 1 is first */
  rank: number;
  /** 0 to 100, 100 is healthy */
  score: number;
  failing: number;
  reasons: AttentionReason[];
}

export interface AttentionResult {
  items: AttentionItem[];
  total: number;
  /** how many items of the kind were looked at, failing or not: 0 means there was nothing to rank, not that all is well */
  considered: number;
  unranked: number;
  rank: AttentionRank;
}

type Candidate = Omit<AttentionItem, 'rank' | 'failing'>;

const DEFAULT_TEXT: Record<RepositoryCheckId, Required<TextOverride>> = {
  ciFailing: {
    label: 'Builds pass',
    detail: 'The latest build on the default branch failed',
    detailNotMet: '',
  },
  slowFirstReview: {
    label: 'Pull requests get a first review in time',
    detail:
      'A first review takes {hours} hours at the median, over the {limit} hour limit',
    detailNotMet: '',
  },
  mergedWithoutReview: {
    label: 'Merges are reviewed',
    detail: '{percent}% of merges had no review, over the {limit}% limit',
    detailNotMet: '',
  },
  lowBusFactor: {
    label: 'More than one person commits',
    detail: 'The bus factor is {busFactor}, below {limit}',
    detailNotMet: '',
  },
  staleBranches: {
    label: 'No stale branches',
    detail: '{count} stale branch(es), more than the {limit} allowed',
    detailNotMet: '',
  },
  noRecentRelease: {
    label: 'Released recently',
    detail: 'The last release was {days} days ago, over the {limit} day limit',
    detailNotMet: '',
  },
};

/** The failing checks of one repository, from the facts it has; a fact that is missing is not a failure (MET-ATT-5, MET-ATT-6). */
function repositoryReasons(
  i: RepositoryInsights,
  cfg: AttentionConfig,
): AttentionReason[] {
  const t = cfg.thresholds;
  const failing: Array<[RepositoryCheckId, Record<string, number>]> = [];
  if (i.ci?.defaultBranchCiPassing === false) failing.push(['ciFailing', {}]);
  const review = i.pullRequests.medianHoursToFirstReview;
  if (review !== undefined && review > t.reviewSlaHours) {
    failing.push([
      'slowFirstReview',
      { hours: review, limit: t.reviewSlaHours },
    ]);
  }
  const unreviewed = i.pullRequests.mergedWithoutReviewPercent;
  if (
    unreviewed !== undefined &&
    unreviewed > t.maxMergedWithoutReviewPercent
  ) {
    failing.push([
      'mergedWithoutReview',
      { percent: unreviewed, limit: t.maxMergedWithoutReviewPercent },
    ]);
  }
  const bus = i.ownership.busFactor;
  if (bus !== undefined && bus < t.minBusFactor) {
    failing.push(['lowBusFactor', { busFactor: bus, limit: t.minBusFactor }]);
  }
  if (i.branches.staleBranchCount > t.maxStaleBranches) {
    failing.push([
      'staleBranches',
      { count: i.branches.staleBranchCount, limit: t.maxStaleBranches },
    ]);
  }
  const release = i.branches.daysSinceLastRelease;
  if (release !== undefined && release > t.maxDaysSinceRelease) {
    failing.push([
      'noRecentRelease',
      { days: release, limit: t.maxDaysSinceRelease },
    ]);
  }
  return failing.map(([id, vars]) => ({
    id,
    label: cfg.texts[id]?.label ?? DEFAULT_TEXT[id].label,
    detail: fill(cfg.texts[id]?.detail ?? DEFAULT_TEXT[id].detail, vars),
    points: cfg.weights[id],
  }));
}

const sum = (r: AttentionReason[]) => r.reduce((a, b) => a + b.points, 0);

function recordCandidates(
  records: DecisionRecordEntity[],
  o: AttentionOptions,
): Candidate[] {
  const wanted = o.kind.toUpperCase();
  return records
    .filter(r => r.kind === wanted)
    .map(r => {
      const health = computeHealth(
        r,
        o.now,
        o.weights,
        o.staleProposalDays,
        o.healthTexts,
      );
      return {
        ref: `${o.kind}:${r.metadata.namespace ?? 'default'}/${
          r.metadata.name
        }`,
        kind: o.kind,
        title: r.metadata.title ?? r.metadata.name,
        score: health.score,
        reasons: health.checks
          .filter(c => !c.passed)
          .map(c => ({
            id: c.id,
            label: c.label,
            detail: c.detail,
            points: c.deduction,
          })),
      };
    });
}

const nsOf = (e: RepositoryInsightsEntity) => e.metadata.namespace ?? 'default';

function repositoryCandidates(
  input: AttentionInput,
  o: AttentionOptions,
): { candidates: Candidate[]; unranked: number; seen: number } {
  const facts = new Map(
    input.repositories.map(e => [
      `component:${nsOf(e)}/${e.metadata.name}`,
      e.spec.insights,
    ]),
  );
  const candidates: Candidate[] = [];
  let unranked = 0;
  let seen = 0;
  for (const c of input.components) {
    const kind = c.type === 'service' ? 'service' : 'component';
    if (kind !== o.kind || (o.ownerFilter && !o.ownerFilter(c.owner))) continue;
    seen += 1;
    const insights = facts.get(c.ref);
    if (!insights) {
      unranked += 1;
      continue;
    }
    const reasons = repositoryReasons(insights, o.cfg);
    candidates.push({
      ref: c.ref,
      kind,
      title: c.title,
      score: Math.max(0, Math.round(100 - sum(reasons))),
      reasons,
    });
  }
  return { candidates, unranked, seen };
}

const withSeen = (candidates: Candidate[]) => ({
  candidates,
  unranked: 0,
  seen: candidates.length,
});

const byTitle = (a: Candidate, b: Candidate) => a.title.localeCompare(b.title);

/** Position of the first rule an item meets, and the points of that check; an item that meets none goes last. */
function ruleOf(c: Candidate, rules: string[]) {
  const hit = c.reasons
    .map(r => ({ at: rules.indexOf(r.id), points: r.points }))
    .filter(h => h.at >= 0)
    .sort((a, b) => a.at - b.at)[0];
  return hit ?? { at: Number.POSITIVE_INFINITY, points: 0 };
}

const SORTS: Record<
  AttentionRank,
  (rules: string[]) => (a: Candidate, b: Candidate) => number
> = {
  checks: () => (a, b) =>
    b.reasons.length - a.reasons.length ||
    sum(b.reasons) - sum(a.reasons) ||
    byTitle(a, b),
  score: () => (a, b) =>
    a.score - b.score || b.reasons.length - a.reasons.length || byTitle(a, b),
  rules: rules => (a, b) => {
    const x = ruleOf(a, rules);
    const y = ruleOf(b, rules);
    return (
      (x.at === y.at ? 0 : Math.sign(x.at - y.at)) ||
      y.points - x.points ||
      byTitle(a, b)
    );
  },
};

/**
 * The items of one kind that need attention first, ranked the way the reader chose (MET-ATT-1 to MET-ATT-7). Pure: it reads
 * what is already stored and calls nothing (MET-ATT-9).
 */
export function attentionRows(
  input: AttentionInput,
  o: AttentionOptions,
): AttentionResult {
  const isRecord = o.kind === 'adr' || o.kind === 'rfc';
  const found = isRecord
    ? withSeen(recordCandidates(input.records, o))
    : repositoryCandidates(input, o);
  const items = found.candidates
    .filter(c => c.reasons.length > 0)
    .sort(SORTS[o.rank](o.cfg.rules[o.kind]))
    .map((c, i) => ({
      ...c,
      rank: i + 1,
      failing: c.reasons.length,
    }));
  return {
    items,
    total: items.length,
    considered: found.seen,
    unranked: found.unranked,
    rank: o.rank,
  };
}
