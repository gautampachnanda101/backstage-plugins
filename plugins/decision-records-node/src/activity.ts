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
  /** the clear GitHub login; set only when `decisionRecords.privacy.showLogins` is true (NODE-ACT-4) */
  authorLogin?: string;
  authorRef?: string;
  reviewers: {
    hash: string;
    /** set only when `decisionRecords.privacy.showLogins` is true (NODE-ACT-4) */
    login?: string;
    ref?: string;
    approved: boolean;
  }[];
  /**
   * Who commented, counted per person from the first 100 review-thread and 100 conversation comments (NODE-ACT-5).
   * The sum never exceeds `commentCount`, which is the total GitHub reports. Absent on activity stored before the
   * engagement views existed, and on activity of sample folders, until the repository is scanned again.
   */
  commenters?: {
    hash: string;
    /** set only when `decisionRecords.privacy.showLogins` is true (NODE-ACT-4) */
    login?: string;
    ref?: string;
    reviewComments: number;
    conversationComments: number;
  }[];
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
    /** set only when `decisionRecords.privacy.showLogins` is true (NODE-ACT-4) */
    authorLogin?: string;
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
