import type { Entity } from '@backstage/catalog-model';

/** The facts one ADR or RFC offers to Tech Insights checks. @public */
export interface DecisionFacts {
  statusCategory: string;
  /** whole days since the last commit or pull request activity; absent when git activity is unknown */
  daysSinceLastActivity?: number;
  /** whole days since the first commit, for a record still open; absent otherwise */
  daysOpen?: number;
  /** whole days from the first commit to the latest merged pull request, for a decided record */
  daysToDecision?: number;
  commitCount: number;
  openPullRequests: number;
  reviewComments: number;
  unresolvedThreads: number;
  /** true when the record is open and has had no activity for longer than the stale limit */
  isStaleOpen: boolean;
  /** false when the latest merged pull request had no approval */
  reviewedBeforeMerge: boolean;
  /** false when an accepted record is past its review date */
  reviewNotOverdue: boolean;
  hasOwner: boolean;
  /** true for an RFC, and for an ADR that says what it is a decision for */
  hasRequiredLinks: boolean;
  /** how complete the record is against its template, 0 to 100 */
  completenessPercent: number;
  findingCount: number;
  /** people who reviewed or commented, counted once each; absent when no pull request touched the record */
  participantCount?: number;
  reviewerCount?: number;
  commenterCount?: number;
  /** median hours from opening a pull request to its first review; absent when none was reviewed */
  hoursToFirstReview?: number;
}

type Pr = {
  state: string;
  openedAt: string;
  mergedAt?: string;
  approvals: number;
  commentCount: number;
  reviewThreads: number;
  resolvedThreads: number;
  firstReviewAt?: string;
  participants?: number;
  reviewers?: Array<{ hash: string }>;
  commenters?: Array<{ hash: string }>;
};
type Spec = {
  statusCategory?: string;
  owner?: string;
  reviewBy?: string;
  decisionFor?: string[];
  completeness?: number;
  warnings?: unknown[];
  activity?: {
    commitCount: number;
    firstCommitAt?: string;
    lastCommitAt?: string;
    prs: Pr[];
  };
};

const DAY = 86_400_000;
const HOUR = 3_600_000;
const days = (from: string, to: Date) =>
  Math.max(0, Math.floor((to.getTime() - Date.parse(from)) / DAY));

/** Works out the facts of one record from the entity the catalog module produced. Pure. @public */
export function computeDecisionFacts(
  entity: Pick<Entity, 'kind' | 'spec'>,
  now: Date,
  staleProposalDays: number,
): DecisionFacts {
  const spec = (entity.spec ?? {}) as Spec;
  const activity = spec.activity;
  const prs = activity?.prs ?? [];
  const category = spec.statusCategory ?? 'open';

  const moments = [
    activity?.lastCommitAt,
    ...prs.flatMap(p => [p.openedAt, p.mergedAt]),
  ]
    .filter((m): m is string => Boolean(m))
    .map(Date.parse);
  const last = moments.length ? Math.max(...moments) : undefined;
  const sinceLast =
    last === undefined ? undefined : days(new Date(last).toISOString(), now);

  const reviewers = new Set(
    prs.flatMap(p => (p.reviewers ?? []).map(x => x.hash)),
  );
  const commenters = new Set(
    prs.flatMap(p => (p.commenters ?? []).map(x => x.hash)),
  );
  const people = new Set([...reviewers, ...commenters]);
  const waits = prs
    .filter(p => p.firstReviewAt)
    .map(p => (Date.parse(p.firstReviewAt!) - Date.parse(p.openedAt)) / HOUR)
    .sort((a, b) => a - b);
  const mid = Math.floor(waits.length / 2);
  const hours =
    waits.length % 2 ? waits[mid] : (waits[mid - 1] + waits[mid]) / 2;

  const merged = prs
    .filter(p => p.mergedAt)
    .sort((a, b) => Date.parse(b.mergedAt!) - Date.parse(a.mergedAt!));
  const decidedAt = merged[0]?.mergedAt;
  const first = activity?.firstCommitAt;

  return {
    statusCategory: category,
    ...(sinceLast === undefined ? {} : { daysSinceLastActivity: sinceLast }),
    ...(category === 'open' && first ? { daysOpen: days(first, now) } : {}),
    ...(category !== 'open' && first && decidedAt
      ? {
          daysToDecision: Math.max(
            0,
            Math.floor((Date.parse(decidedAt) - Date.parse(first)) / DAY),
          ),
        }
      : {}),
    commitCount: activity?.commitCount ?? 0,
    openPullRequests: prs.filter(p => p.state === 'open').length,
    reviewComments: prs.reduce((n, p) => n + p.commentCount, 0),
    unresolvedThreads: prs.reduce(
      (n, p) => n + Math.max(0, p.reviewThreads - p.resolvedThreads),
      0,
    ),
    isStaleOpen:
      category === 'open' &&
      sinceLast !== undefined &&
      sinceLast > staleProposalDays,
    reviewedBeforeMerge: merged.length === 0 || merged[0].approvals > 0,
    reviewNotOverdue: !(
      category === 'accepted' &&
      spec.reviewBy &&
      Date.parse(spec.reviewBy) < now.getTime()
    ),
    hasOwner: Boolean(spec.owner) && spec.owner !== 'group:default/unknown',
    hasRequiredLinks:
      entity.kind.toLowerCase() === 'rfc' ||
      (spec.decisionFor?.length ?? 0) > 0,
    completenessPercent: Math.round((spec.completeness ?? 0) * 100),
    findingCount: spec.warnings?.length ?? 0,
    ...(prs.length
      ? {
          participantCount: Math.max(
            people.size,
            ...prs.map(p => p.participants ?? 0),
          ),
          reviewerCount: reviewers.size,
          commenterCount: commenters.size,
        }
      : {}),
    ...(waits.length
      ? { hoursToFirstReview: Math.round(hours * 10) / 10 }
      : {}),
  };
}
