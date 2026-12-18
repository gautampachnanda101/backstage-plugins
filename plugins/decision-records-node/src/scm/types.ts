import type { RepoActivity } from '../activity';
import type { RepoRef, ScmType } from '../repoRef';

/** @public */
export type DiscoveryTarget =
  | { kind: 'github-org'; host: string; org: string; topics?: string[] }
  | {
      kind: 'gitlab-group';
      host: string;
      group: string;
      includeSubgroups: boolean;
    }
  | {
      kind: 'bitbucket-workspace';
      host: string;
      workspace: string;
      project?: string;
    }
  | {
      kind: 'azure-project';
      host: string;
      organization: string;
      project: string;
    };

/** @public */
export interface OpenPullRequestRequest {
  repo: RepoRef;
  baseBranch?: string;
  /** must start with `adr/` or `rfc/` */
  branchName: string;
  title: string;
  body: string;
  commitMessage: string;
  files: { path: string; content: string }[];
  coAuthor?: { name: string; email?: string };
  reviewers?: { users?: string[]; teams?: string[] };
  /** never persisted or logged */
  onBehalfOfToken?: string;
}

/** @public */
export interface OpenPullRequestResult {
  url: string;
  number: number;
  branch: string;
}

/** @public */
export interface RawWebhookRequest {
  headers: Record<string, string>;
  rawBody: Buffer;
  remoteAddress?: string;
}

/** @public */
export type WebhookVerification =
  | { ok: true; deliveryId: string }
  | {
      ok: false;
      reason:
        | 'missing-signature'
        | 'bad-signature'
        | 'too-large'
        | 'unsupported';
    };

/** @public */
export interface RepoEvent {
  type: 'push' | 'pull_request' | 'review' | 'comment';
  repo: RepoRef;
  changedPaths?: string[];
  prNumber?: number;
}

/**
 * What a provider read from one repository for the repository facts (MET-REP-3 to MET-REP-7). Authors are already hashed
 * (ADR009), so nothing here names a person. Each list is bounded by the provider (ADR011). @public
 */
export interface RepositorySnapshot {
  headSha: string;
  defaultBranch: string;
  pulls: Array<{
    number: number;
    state: 'open' | 'merged' | 'closed';
    openedAt: string;
    firstReviewAt?: string;
    approvedAt?: string;
    mergedAt?: string;
  }>;
  workflowRuns: Array<{
    branch: string;
    conclusion: string;
    attempt: number;
    startedAt: string;
    completedAt?: string;
  }>;
  checkRuns: Array<{ name: string; conclusion: string }>;
  branches: Array<{ name: string; lastCommitAt: string; aheadBy: number }>;
  commits: Array<{ author: string; at: string; files?: string[] }>;
  releases: Array<{ publishedAt: string }>;
  /** size in bytes by path, for the files that changed in the window */
  fileSizes: Record<string, number>;
}

/** The answer to {@link ScmProvider.canOpenPullRequests}: allowed, or why not. @public */
export type PullRequestAccess =
  | { allowed: true }
  | { allowed: false; reason: 'no-identity' | 'read-only' };

/** All SCM access goes through this interface (SPEC-02 §2). @public */
export interface ScmProvider {
  readonly type: ScmType;
  supports(host: string): boolean;
  listRepositories(
    target: DiscoveryTarget,
    signal?: AbortSignal,
  ): AsyncIterable<RepoRef>;
  getHeadSha(repo: RepoRef): Promise<string>;
  getVisibility(repo: RepoRef): Promise<'public' | 'internal' | 'private'>;
  listReadPrincipals?(
    repo: RepoRef,
  ): Promise<{ users: string[]; teams: string[] }>;
  getRepoMetadata(repo: RepoRef): Promise<{
    topics: string[];
    archived: boolean;
    groupPath?: string;
    project?: string;
  }>;
  getActivity(
    repo: RepoRef,
    paths: string[],
    since: string | undefined,
  ): Promise<RepoActivity>;
  /** A short string that changes when the head or the pull request list does, so an unchanged repository is not read again (MET-REP-2). Optional: a provider without it is skipped. */
  getInsightsFingerprint?(repo: RepoRef): Promise<string>;
  /** The raw facts of one repository over the last `windowDays` days (MET-REP-1). Optional: a provider without it is skipped. */
  getRepositorySnapshot?(
    repo: RepoRef,
    opts: { windowDays: number },
  ): Promise<RepositorySnapshot>;
  openPullRequest(req: OpenPullRequestRequest): Promise<OpenPullRequestResult>;
  /**
   * Whether a pull request can be opened in this repository with the user's own token, when there is one, or else
   * with the provider's own identity, and why not (BE-AUTH-11). It never writes. Optional: a provider that does not
   * say is taken to be able to.
   */
  canOpenPullRequests?(
    repo: RepoRef,
    userToken?: string,
  ): Promise<PullRequestAccess>;
  verifyWebhook(req: RawWebhookRequest, secrets: string[]): WebhookVerification;
  toRepoEvent(
    payload: unknown,
    headers: Record<string, string>,
  ): RepoEvent | undefined;
}
