import { sha256Hex } from './hashing';
import type { ScmType } from './repoRef';

/** @public */
export interface PullRequestActivity {
  number: number;
  url: string;
  state: 'open' | 'merged' | 'closed';
  title: string;
  /** record paths touched */
  paths: string[];
  openedAt: string;
  mergedAt?: string;
  closedAt?: string;
  firstReviewAt?: string;
  authorHash: string;
  authorRef?: string;
  reviewers: { hash: string; ref?: string; approved: boolean }[];
  approvals: number;
  commentCount: number;
  reviewThreads: number;
  resolvedThreads: number;
  participants: number;
}

/** Git activity for decision files. Counts and metadata only (ADR009, NODE-ACT-3). @public */
export interface RepoActivity {
  cursor: string;
  commits: {
    sha: string;
    path: string;
    authorHash: string;
    authorRef?: string;
    date: string;
    additions?: number;
    deletions?: number;
  }[];
  pullRequests: PullRequestActivity[];
  branches: {
    name: string;
    paths: string[];
    lastCommitDate: string;
    aheadBy?: number;
  }[];
}

/** Hashes an SCM login so that identities are never stored in clear. @public */
export function identityHash(
  salt: string,
  scm: ScmType,
  login: string,
): string {
  return sha256Hex(`${salt}${scm}:${login}`);
}
