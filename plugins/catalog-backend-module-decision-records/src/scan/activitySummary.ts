import type {
  PullRequestSummary,
  RecordActivity,
} from '@gpachnanda/plugin-decision-records-common';
import type {
  PullRequestActivity,
  RepoActivity,
} from '@gpachnanda/plugin-decision-records-node';
import { byCodeUnit } from './byCodeUnit';

const MAX_PRS = 20;
const MAX_PEOPLE = 20;

function prSummary(p: PullRequestActivity): PullRequestSummary {
  return {
    number: p.number,
    url: p.url,
    state: p.state,
    title: p.title,
    openedAt: p.openedAt,
    ...(p.mergedAt ? { mergedAt: p.mergedAt } : {}),
    ...(p.closedAt ? { closedAt: p.closedAt } : {}),
    ...(p.firstReviewAt ? { firstReviewAt: p.firstReviewAt } : {}),
    approvals: p.approvals,
    commentCount: p.commentCount,
    reviewThreads: p.reviewThreads,
    resolvedThreads: p.resolvedThreads,
    participants: p.participants,
    ...(p.reviewers.length
      ? { reviewers: p.reviewers.slice(0, MAX_PEOPLE) }
      : {}),
    ...(p.commenters?.length
      ? {
          commenters: [...p.commenters]
            .sort(
              (x, y) =>
                y.reviewComments +
                y.conversationComments -
                (x.reviewComments + x.conversationComments),
            )
            .slice(0, MAX_PEOPLE),
        }
      : {}),
  };
}

/**
 * The bounded activity summary of one record file, carried on its entity (ADR020).
 * Counts, timings and branch names only; identities and content never leave the scanner.
 * `collectedAt` is the latest event timestamp. Returns undefined when nothing touched the file.
 * @public
 */
export function summarizeActivity(
  a: RepoActivity,
  path: string,
): RecordActivity | undefined {
  const commits = a.commits.filter(c => c.path === path);
  const prs = a.pullRequests
    .filter(p => p.paths.includes(path))
    .sort((x, y) => y.openedAt.localeCompare(x.openedAt))
    .slice(0, MAX_PRS)
    .map(prSummary);
  const branches = a.branches
    .filter(b => b.paths.includes(path))
    .map(b => ({ name: b.name, lastCommitAt: b.lastCommitDate }));
  if (!commits.length && !prs.length && !branches.length) {
    return undefined;
  }
  const dates = commits.map(c => c.date).sort();
  // deterministic on purpose: a wall-clock value would change the entity on every scan
  const events = [
    ...dates,
    ...prs.flatMap(p => [p.openedAt, p.mergedAt, p.closedAt, p.firstReviewAt]),
    ...branches.map(b => b.lastCommitAt),
  ].filter((d): d is string => d !== undefined);
  return {
    collectedAt: events.sort(byCodeUnit)[events.length - 1],
    commitCount: new Set(commits.map(c => c.sha)).size,
    ...(dates.length
      ? { firstCommitAt: dates[0], lastCommitAt: dates[dates.length - 1] }
      : {}),
    prs,
    branches,
  };
}
