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
  openPullRequest(req: OpenPullRequestRequest): Promise<OpenPullRequestResult>;
  verifyWebhook(req: RawWebhookRequest, secrets: string[]): WebhookVerification;
  toRepoEvent(
    payload: unknown,
    headers: Record<string, string>,
  ): RepoEvent | undefined;
}
