import { InputError } from '@backstage/errors';
import type {
  DecisionRecordEntity,
  PullRequestSummary,
} from '@gpachnanda/plugin-decision-records-common';

/** What the engagement calculations need besides the records (MET-ENG-5). */
export interface EngagementContext {
  /** `decisionRecords.privacy.showLogins` */
  showLogins: boolean;
  /** catalog User entity ref to display name, for the people a User maps to */
  users: Map<string, string>;
}

/** A person as the API shows them: a name, or a label when no name may be shown (MET-ENG-5). */
export type Named = { name: string } | { label: string };

type Who = { hash: string; login?: string; ref?: string };

const HOUR_MS = 3_600_000;
const ANNOTATION_REPO = 'decisions.backstage.io/repo';
const SORTS = ['comments', 'participants', 'hoursToFirstReview', 'title'];
const ROLES = ['reviewer', 'commenter', 'any'];

function named(p: Who, ctx: EngagementContext): Named {
  const mapped = p.ref ? ctx.users.get(p.ref) : undefined;
  if (mapped) return { name: mapped };
  if (ctx.showLogins && p.login) return { name: p.login };
  return { label: `Unmapped person ${p.hash.slice(0, 8)}` };
}

const refOf = (r: DecisionRecordEntity) =>
  `${r.kind.toLowerCase()}:default/${r.metadata.name}`;

function median(xs: number[]): number | undefined {
  if (!xs.length) return undefined;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** Hours from opening to the first review, to one decimal place (MET-ENG-6). */
function hoursToFirstReview(p: PullRequestSummary): number | undefined {
  if (!p.firstReviewAt) return undefined;
  const h = (Date.parse(p.firstReviewAt) - Date.parse(p.openedAt)) / HOUR_MS;
  return Math.round(h * 10) / 10;
}

export interface PullRequestDetail {
  number: number;
  url: string;
  state: PullRequestSummary['state'];
  title: string;
  openedAt: string;
  mergedAt?: string;
  hoursToFirstReview?: number;
  reviewers: Array<Named & { approved: boolean }>;
  commenters: Array<
    Named & { reviewComments: number; conversationComments: number }
  >;
}

export interface RecordEngagement {
  ref: string;
  kind: string;
  title: string;
  repo?: string;
  pullRequests: Array<{
    number: number;
    url: string;
    state: PullRequestSummary['state'];
  }>;
  comments: number;
  commenters: number;
  reviewers: number;
  approvals: number;
  participants: number;
  hoursToFirstReview?: number;
  unresolvedThreads: number;
}

export type RecordEngagementDetail = Omit<RecordEngagement, 'pullRequests'> & {
  pullRequests: PullRequestDetail[];
};

/** The engagement figures of one record, from the pull requests on its entity (MET-ENG-2, MET-ENG-3, MET-ENG-6). */
export function recordEngagement(
  r: DecisionRecordEntity,
  ctx: EngagementContext,
): RecordEngagement;
export function recordEngagement(
  r: DecisionRecordEntity,
  ctx: EngagementContext,
  detail: true,
): RecordEngagementDetail;
export function recordEngagement(
  r: DecisionRecordEntity,
  ctx: EngagementContext,
  detail?: true,
): RecordEngagement | RecordEngagementDetail {
  const prs = r.spec.activity?.prs ?? [];
  const reviewers = new Set(
    prs.flatMap(p => p.reviewers ?? []).map(x => x.hash),
  );
  const commenters = new Set(
    prs.flatMap(p => p.commenters ?? []).map(x => x.hash),
  );
  const people = new Set([...reviewers, ...commenters]);
  const hours = median(
    prs.map(hoursToFirstReview).filter((h): h is number => h !== undefined),
  );
  const repo = r.metadata.annotations?.[ANNOTATION_REPO];
  const figures = {
    ref: refOf(r),
    kind: r.kind,
    title: r.metadata.title ?? r.metadata.name,
    ...(repo ? { repo } : {}),
    comments: prs.reduce((n, p) => n + p.commentCount, 0),
    commenters: commenters.size,
    reviewers: reviewers.size,
    approvals: prs.reduce((n, p) => n + p.approvals, 0),
    participants: Math.max(people.size, ...prs.map(p => p.participants), 0),
    ...(hours === undefined ? {} : { hoursToFirstReview: hours }),
    unresolvedThreads: prs.reduce(
      (n, p) => n + p.reviewThreads - p.resolvedThreads,
      0,
    ),
  };
  if (!detail) {
    return {
      ...figures,
      pullRequests: prs.map(p => ({
        number: p.number,
        url: p.url,
        state: p.state,
      })),
    };
  }
  return {
    ...figures,
    pullRequests: prs.map(p => {
      const h = hoursToFirstReview(p);
      return {
        number: p.number,
        url: p.url,
        state: p.state,
        title: p.title,
        openedAt: p.openedAt,
        ...(p.mergedAt ? { mergedAt: p.mergedAt } : {}),
        ...(h === undefined ? {} : { hoursToFirstReview: h }),
        reviewers: (p.reviewers ?? []).map(x => ({
          ...named(x, ctx),
          approved: x.approved,
        })),
        commenters: (p.commenters ?? []).map(x => ({
          ...named(x, ctx),
          reviewComments: x.reviewComments,
          conversationComments: x.conversationComments,
        })),
      };
    }),
  };
}

/** One row per record, filtered by repository and sorted (MET-ENG-2). The caller filters by organisation unit. */
export function engagementRows(
  records: DecisionRecordEntity[],
  ctx: EngagementContext,
  opts: { repo?: string; sort?: string } = {},
): RecordEngagement[] {
  const sort = opts.sort ?? 'comments';
  if (!SORTS.includes(sort)) {
    throw new InputError(`sort must be one of ${SORTS.join(', ')}`);
  }
  const rows = records
    .map(r => recordEngagement(r, ctx))
    .filter(r => !opts.repo || r.repo === opts.repo);
  // the number to sort by, largest first; a record with no review sorts last when sorting by review time
  const key = (r: RecordEngagement) => {
    if (sort === 'title') return 0;
    if (sort === 'hoursToFirstReview') return r.hoursToFirstReview ?? -1;
    return r[sort as 'comments' | 'participants'];
  };
  return rows.sort(
    (a, b) =>
      key(b) - key(a) ||
      a.title.localeCompare(b.title) ||
      a.ref.localeCompare(b.ref),
  );
}

export interface Contributor {
  /** the first 12 characters of the person's hash: a stable key that is not a login */
  id: string;
  name?: string;
  label?: string;
  comments: number;
  reviews: number;
  approvals: number;
  records: number;
}

/** People ranked by comments, each counted once per record (MET-ENG-4). The caller filters by organisation unit. */
export function contributors(
  records: DecisionRecordEntity[],
  ctx: EngagementContext,
  opts: { role?: string },
): Contributor[] {
  const role = opts.role ?? 'any';
  if (!ROLES.includes(role)) {
    throw new InputError(`role must be one of ${ROLES.join(', ')}`);
  }
  type Tally = Contributor & { who: Who; seen: Set<string> };
  const tallies = new Map<string, Tally>();
  const tally = (who: Who, ref: string): Tally => {
    let t = tallies.get(who.hash);
    if (!t) {
      t = {
        id: who.hash.slice(0, 12),
        ...named(who, ctx),
        comments: 0,
        reviews: 0,
        approvals: 0,
        records: 0,
        who,
        seen: new Set(),
      };
      tallies.set(who.hash, t);
    }
    if (!t.seen.has(ref)) {
      t.seen.add(ref);
      t.records += 1;
    }
    return t;
  };
  for (const r of records) {
    const ref = refOf(r);
    for (const p of r.spec.activity?.prs ?? []) {
      for (const x of p.reviewers ?? []) {
        const t = tally(x, ref);
        t.reviews += 1;
        if (x.approved) t.approvals += 1;
      }
      for (const x of p.commenters ?? []) {
        tally(x, ref).comments += x.reviewComments + x.conversationComments;
      }
    }
  }
  return [...tallies.values()]
    .filter(
      t =>
        role === 'any' ||
        (role === 'reviewer' ? t.reviews > 0 : t.comments > 0),
    )
    .map(({ who: _who, seen: _seen, ...c }) => c)
    .sort(
      (a, b) =>
        b.comments - a.comments ||
        b.reviews - a.reviews ||
        a.id.localeCompare(b.id),
    );
}

const MAX_LIMIT = 100;
const DEFAULT_LIMIT = 25;

const encode = (offset: number) =>
  Buffer.from(`o:${offset}`).toString('base64url');
function decode(cursor: string): number {
  const m = /^o:(\d+)$/.exec(Buffer.from(cursor, 'base64url').toString());
  if (!m) throw new InputError('cursor is not valid');
  return Number(m[1]);
}

/** One page of a list: `limit` 1 to 100 (default 25) and an opaque cursor (ADR011). */
export function paginate<T>(
  all: T[],
  opts: { limit?: string; cursor?: string },
): { items: T[]; total: number; nextCursor?: string } {
  const limit = opts.limit === undefined ? DEFAULT_LIMIT : Number(opts.limit);
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
    throw new InputError(`limit must be a whole number from 1 to ${MAX_LIMIT}`);
  }
  const offset = opts.cursor === undefined ? 0 : decode(opts.cursor);
  const end = offset + limit;
  return {
    items: all.slice(offset, end),
    total: all.length,
    ...(end < all.length ? { nextCursor: encode(end) } : {}),
  };
}
