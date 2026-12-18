import type { HostUsage } from '@gpachnanda/plugin-decision-records-common';
import { createHmac, timingSafeEqual } from 'crypto';
import { InputError, NotAllowedError, NotFoundError } from '@backstage/errors';
import {
  DefaultGithubCredentialsProvider,
  GithubCredentialsProvider,
  GithubIntegrationConfig,
  ScmIntegrationRegistry,
} from '@backstage/integration';
import {
  DiscoveryTarget,
  LIMITS,
  OpenPullRequestRequest,
  OpenPullRequestResult,
  PullRequestAccess,
  PullRequestActivity,
  RawWebhookRequest,
  RepoActivity,
  RepoEvent,
  RepoRef,
  RepositorySnapshot,
  ScmProvider,
  WebhookVerification,
  assertValidPullRequest,
  identityHash,
  redactError,
} from '@gpachnanda/plugin-decision-records-node';
import { Octokit } from '@octokit/rest';
import { z } from 'zod';
import { GithubAppAuthor } from './appAuth';
import { HostGate } from '../hostGate';
import { readSnapshot } from './insightsReader';

/** Largest numbers of vendor objects read per repository, so that no query is unbounded (ADR011). */
const MAX_COMMITS_PER_PATH = 100;
const MAX_PULLS = 50;
const MAX_FILES_PER_PULL = 100;
const MAX_REVIEWS_PER_PULL = 100;
const MAX_BRANCHES = 50;
const EPOCH = new Date(0).toISOString();
const UNKNOWN = 'unknown';

/** Options for {@link GithubScmProvider}. @public */
export interface GithubScmProviderOptions {
  integrations: ScmIntegrationRegistry;
  /** `decisionRecords.privacy.identitySalt` (NODE-ACT-1) */
  salt: string;
  /** `decisionRecords.privacy.showLogins`: also keep the clear login next to each hash (NODE-ACT-4, ADR026); default true in the config, off when unset here */
  showLogins?: boolean;
  /** defaults to `DefaultGithubCredentialsProvider` (SCM-GH-1) */
  credentials?: GithubCredentialsProvider;
  /** one gate per host (SCM-ALL-3 … SCM-ALL-5); tests inject a gate that does not sleep */
  gateFor?: (host: string) => HostGate;
  /** the dedicated App that opens pull requests when there is no user token (SCM-GH-2a) */
  authoring?: GithubAppAuthor;
}

/** Webhook secrets configured for a host: the `webhookSecret` of each GitHub App (SCM-GH-1). @public */
export function githubWebhookSecrets(
  integrations: ScmIntegrationRegistry,
  host: string,
): string[] {
  const apps = integrations.github.byHost(host)?.config.apps ?? [];
  return apps.flatMap(a => (a.webhookSecret ? [a.webhookSecret] : []));
}

const secretsOf = (c: GithubIntegrationConfig): string[] =>
  [
    c.token,
    ...(c.apps ?? []).flatMap(a => [
      a.clientSecret,
      a.privateKey,
      a.webhookSecret,
    ]),
  ].filter((s): s is string => Boolean(s));

const matchesAny = (file: string, paths: string[]): boolean =>
  paths.some(p => {
    const dir = p.replace(/\/+$/, '');
    return file === dir || file.startsWith(`${dir}/`);
  });

type RepoJson = {
  name: string;
  owner: { login: string };
  default_branch: string;
  visibility?: string;
  private?: boolean;
  archived?: boolean;
  topics?: string[];
};

const visibilityOf = (r: RepoJson): 'public' | 'internal' | 'private' => {
  if (r.visibility === 'public' || r.visibility === 'internal') {
    return r.visibility;
  }
  return r.visibility === 'private' || r.private ? 'private' : 'public';
};

const stateOf = (d: {
  merged_at?: string | null;
  state: string;
}): PullRequestActivity['state'] => {
  if (d.merged_at) return 'merged';
  return d.state === 'closed' ? 'closed' : 'open';
};

const lower = (h: Record<string, string>): Record<string, string> =>
  Object.fromEntries(Object.entries(h).map(([k, v]) => [k.toLowerCase(), v]));

const eventSchema = z.object({
  repository: z.object({
    name: z.string(),
    owner: z.object({ login: z.string() }),
    html_url: z.string().url(),
  }),
  commits: z
    .array(
      z.object({
        added: z.array(z.string()).default([]),
        modified: z.array(z.string()).default([]),
        removed: z.array(z.string()).default([]),
      }),
    )
    .default([]),
  pull_request: z.object({ number: z.number() }).optional(),
  issue: z
    .object({ number: z.number(), pull_request: z.unknown().optional() })
    .optional(),
});

// One request per pull request reads the review threads and who wrote the comments (SCM-GH-3a): no request per comment.
const THREADS = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      comments(first: 100) { nodes { author { login } } }
      reviewThreads(first: 100) {
        totalCount
        nodes { isResolved comments(first: 100) { nodes { author { login } } } }
      }
    }
  }
}`;

type CommentNodes = { nodes?: { author: { login: string } | null }[] };
type ThreadsResult = {
  repository: {
    pullRequest: {
      comments?: CommentNodes;
      reviewThreads: {
        totalCount: number;
        nodes: { isResolved: boolean; comments?: CommentNodes }[];
      };
    } | null;
  };
};

type HostCounts = {
  requests: number;
  failures: number;
  rateLimit?: NonNullable<HostUsage['rateLimit']>;
};

/** Keeps the rate limit a response reports (`x-ratelimit-*`); a response without a usable one leaves the last alone. */
function noteRateLimit(
  counts: HostCounts,
  headers: Record<string, unknown> | undefined,
): void {
  if (headers?.['x-ratelimit-limit'] === undefined) return;
  const [limit, remaining, reset] = ['limit', 'remaining', 'reset'].map(k =>
    Number(headers[`x-ratelimit-${k}`]),
  );
  if (![limit, remaining, reset].every(Number.isFinite)) return;
  counts.rateLimit = {
    limit,
    remaining,
    resetAt: new Date(reset * 1000).toISOString(),
  };
}

type Client = { octokit: Octokit; secrets: string[]; authenticated: boolean };

/**
 * GitHub and GitHub Enterprise Server (SPEC-05 §2). Reads with the credentials Backstage already manages under
 * `integrations.github`: a GitHub App for organisations, or a read-only token for personal accounts (SCM-GH-2).
 * Pull requests are opened only with the requesting user's own token.
 * @public
 */
export class GithubScmProvider implements ScmProvider {
  readonly type = 'github' as const;
  private readonly credentials: GithubCredentialsProvider;
  private readonly gates = new Map<string, HostGate>();
  private readonly counts = new Map<string, HostCounts>();

  constructor(private readonly opts: GithubScmProviderOptions) {
    this.credentials =
      opts.credentials ??
      DefaultGithubCredentialsProvider.fromIntegrations(opts.integrations);
  }

  supports(host: string): boolean {
    return this.opts.integrations.github.byHost(host) !== undefined;
  }

  async *listRepositories(
    target: DiscoveryTarget,
    signal?: AbortSignal,
  ): AsyncIterable<RepoRef> {
    if (target.kind !== 'github-org') {
      throw new InputError(`GitHub cannot discover a "${target.kind}" target`);
    }
    const { host, org } = target;
    const topics = target.topics ?? [];
    const c = await this.client(host, `https://${host}/${org}`);
    let it = c.octokit.paginate
      .iterator('GET /orgs/{org}/repos', { org, type: 'all', per_page: 100 })
      [Symbol.asyncIterator]() as unknown as AsyncIterator<{
      data: RepoJson[];
    }>;
    let first = true;
    while (!signal?.aborted) {
      let step: IteratorResult<{ data: RepoJson[] }>;
      try {
        step = (await it.next()) as IteratorResult<{ data: RepoJson[] }>;
      } catch (e) {
        if (!first || (e as { status?: number }).status !== 404) {
          throw this.map(e, c.secrets);
        }
        it = (await this.personalPages(c, org))[Symbol.asyncIterator]();
        first = false;
        continue;
      }
      first = false;
      if (step.done) return;
      for (const r of step.value.data) {
        if (!topics.length || (r.topics ?? []).some(t => topics.includes(t))) {
          yield {
            scm: 'github',
            host,
            owner: r.owner.login,
            name: r.name,
            defaultBranch: r.default_branch,
            visibility: visibilityOf(r),
          };
        }
      }
    }
  }

  /** A name that is not an organisation is a user: their own repositories when we are them, else public ones. */
  private async personalPages(
    c: Client,
    name: string,
  ): Promise<AsyncIterable<{ data: RepoJson[] }>> {
    const { users } = c.octokit.rest;
    const me = c.authenticated
      ? await users.getAuthenticated().then(
          r => r.data.login,
          () => undefined,
        )
      : undefined;
    return (
      me?.toLowerCase() === name.toLowerCase()
        ? c.octokit.paginate.iterator('GET /user/repos', {
            affiliation: 'owner',
            per_page: 100,
          })
        : c.octokit.paginate.iterator('GET /users/{username}/repos', {
            username: name,
            per_page: 100,
          })
    ) as AsyncIterable<{ data: RepoJson[] }>;
  }

  private async repoJson(repo: RepoRef): Promise<RepoJson> {
    const c = await this.clientFor(repo);
    return this.guard(
      c.secrets,
      async () =>
        (await c.octokit.rest.repos.get({ owner: repo.owner, repo: repo.name }))
          .data as RepoJson,
    );
  }

  async getHeadSha(repo: RepoRef): Promise<string> {
    const ref =
      repo.defaultBranch ?? (await this.repoJson(repo)).default_branch;
    const c = await this.clientFor(repo);
    return this.guard(c.secrets, async () => {
      const res = await c.octokit.request(
        'GET /repos/{owner}/{repo}/commits/{ref}',
        {
          owner: repo.owner,
          repo: repo.name,
          ref,
          headers: { accept: 'application/vnd.github.sha' },
        },
      );
      return String(res.data).trim();
    });
  }

  async getVisibility(
    repo: RepoRef,
  ): Promise<'public' | 'internal' | 'private'> {
    return visibilityOf(await this.repoJson(repo));
  }

  async listReadPrincipals(
    repo: RepoRef,
  ): Promise<{ users: string[]; teams: string[] }> {
    const c = await this.clientFor(repo);
    const base = { owner: repo.owner, repo: repo.name, per_page: 100 };
    return this.guard(c.secrets, async () => {
      const teams = await c.octokit
        .paginate('GET /repos/{owner}/{repo}/teams', base)
        .catch(e => {
          // personal repositories have no teams
          if ((e as { status?: number }).status === 404) return [];
          throw e;
        });
      const users = await c.octokit.paginate(
        'GET /repos/{owner}/{repo}/collaborators',
        {
          ...base,
          affiliation: 'direct',
        },
      );
      return {
        users: users.map(u => u.login),
        teams: teams.map(t => t.slug),
      };
    });
  }

  async getRepoMetadata(
    repo: RepoRef,
  ): Promise<{ topics: string[]; archived: boolean }> {
    const r = await this.repoJson(repo);
    return { topics: r.topics ?? [], archived: Boolean(r.archived) };
  }

  async getInsightsFingerprint(repo: RepoRef): Promise<string> {
    const sha = await this.getHeadSha(repo);
    const c = await this.clientFor(repo);
    return this.guard(c.secrets, async () => {
      const { data } = await c.octokit.rest.pulls.list({
        owner: repo.owner,
        repo: repo.name,
        state: 'all',
        sort: 'updated',
        direction: 'desc',
        per_page: 1,
      });
      return `${sha}:${data[0]?.updated_at ?? 'none'}`;
    });
  }

  async getRepositorySnapshot(
    repo: RepoRef,
    opts: { windowDays: number },
  ): Promise<RepositorySnapshot> {
    const defaultBranch = await this.defaultBranchOf(repo);
    const headSha = await this.getHeadSha(repo);
    const c = await this.clientFor(repo);
    return this.guard(c.secrets, () =>
      readSnapshot({
        octokit: c.octokit,
        coords: { owner: repo.owner, repo: repo.name },
        defaultBranch,
        headSha,
        windowDays: opts.windowDays,
        now: new Date(),
        hash: login => identityHash(this.opts.salt, 'github', login),
      }),
    );
  }

  async getActivity(
    repo: RepoRef,
    paths: string[],
    since: string | undefined,
  ): Promise<RepoActivity> {
    const c = await this.clientFor(repo);
    const base = await this.defaultBranchOf(repo);
    const { salt, showLogins } = this.opts;
    const hash = (login: string) => identityHash(salt, 'github', login);
    // the clear login is kept only when the organisation opted in (NODE-ACT-4); otherwise the key is absent
    const named = <K extends string>(key: K, login: string | undefined) =>
      (showLogins && login ? { [key]: login } : {}) as { [P in K]?: string };
    const cursor = new Date().toISOString();
    return this.guard(c.secrets, async () => {
      const { rest, graphql } = c.octokit;
      const coords = { owner: repo.owner, repo: repo.name };

      const commits: RepoActivity['commits'] = [];
      for (const path of paths) {
        const { data } = await rest.repos.listCommits({
          ...coords,
          path,
          since,
          per_page: MAX_COMMITS_PER_PATH,
        });
        for (const cm of data) {
          commits.push({
            sha: cm.sha,
            path,
            authorHash: hash(
              cm.author?.login ?? cm.commit.author?.name ?? UNKNOWN,
            ),
            ...named('authorLogin', cm.author?.login),
            date: cm.commit.author?.date ?? EPOCH,
          });
        }
      }

      const pullRequests: PullRequestActivity[] = [];
      const { data: pulls } = await rest.pulls.list({
        ...coords,
        state: 'all',
        sort: 'updated',
        direction: 'desc',
        per_page: MAX_PULLS,
      });
      const cutoff = since ? Date.parse(since) : 0;
      for (const p of pulls) {
        if (Date.parse(p.updated_at) < cutoff) continue;
        const files = (
          await rest.pulls.listFiles({
            ...coords,
            pull_number: p.number,
            per_page: MAX_FILES_PER_PULL,
          })
        ).data
          .map(f => f.filename)
          .filter(f => matchesAny(f, paths));
        if (!files.length) continue;
        const { data: d } = await rest.pulls.get({
          ...coords,
          pull_number: p.number,
        });
        const { data: reviews } = await rest.pulls.listReviews({
          ...coords,
          pull_number: p.number,
          per_page: MAX_REVIEWS_PER_PULL,
        });
        const threads = await graphql<ThreadsResult>(THREADS, {
          owner: repo.owner,
          name: repo.name,
          number: p.number,
        });
        const t = threads.repository.pullRequest?.reviewThreads;
        const author = d.user?.login;
        const approved = new Map<string, boolean>();
        let firstReviewAt: string | undefined;
        for (const r of reviews) {
          const login = r.user?.login;
          if (!login) continue;
          const at = r.submitted_at;
          if (
            login !== author &&
            at &&
            (!firstReviewAt || at < firstReviewAt)
          ) {
            firstReviewAt = at;
          }
          if (login === author) continue;
          if (r.state === 'APPROVED') approved.set(login, true);
          else if (r.state === 'CHANGES_REQUESTED' || r.state === 'DISMISSED') {
            approved.set(login, false);
          } else if (!approved.has(login)) approved.set(login, false);
        }
        const participants = new Set(approved.keys());
        if (author) participants.add(author);
        // who commented, counted per person (NODE-ACT-5); a deleted account has no author and is left out
        const commenters = new Map<
          string,
          { reviewComments: number; conversationComments: number }
        >();
        const count = (
          nodes: NonNullable<CommentNodes['nodes']>,
          kind: 'reviewComments' | 'conversationComments',
        ) => {
          for (const n of nodes) {
            const login = n.author?.login;
            if (!login) continue;
            const tally = commenters.get(login) ?? {
              reviewComments: 0,
              conversationComments: 0,
            };
            tally[kind] += 1;
            commenters.set(login, tally);
          }
        };
        count(
          threads.repository.pullRequest?.comments?.nodes ?? [],
          'conversationComments',
        );
        for (const th of t?.nodes ?? []) {
          count(th.comments?.nodes ?? [], 'reviewComments');
        }
        pullRequests.push({
          number: d.number,
          url: d.html_url,
          state: stateOf(d),
          title: d.title,
          paths: files,
          openedAt: d.created_at,
          mergedAt: d.merged_at ?? undefined,
          closedAt: d.closed_at ?? undefined,
          firstReviewAt,
          authorHash: hash(author ?? UNKNOWN),
          ...named('authorLogin', author),
          reviewers: [...approved].map(([login, ok]) => ({
            hash: hash(login),
            ...named('login', login),
            approved: ok,
          })),
          commenters: [...commenters].map(([login, tally]) => ({
            hash: hash(login),
            ...named('login', login),
            ...tally,
          })),
          approvals: [...approved.values()].filter(Boolean).length,
          commentCount: (d.comments ?? 0) + (d.review_comments ?? 0),
          reviewThreads: t?.totalCount ?? 0,
          resolvedThreads: t?.nodes.filter(n => n.isResolved).length ?? 0,
          participants: participants.size,
        });
      }

      const branches: RepoActivity['branches'] = [];
      const { data: all } = await rest.repos.listBranches({
        ...coords,
        per_page: 100,
      });
      const others = all.map(b => b.name).filter(n => n !== base);
      for (const name of others.slice(0, MAX_BRANCHES)) {
        const { data: cmp } = await rest.repos.compareCommitsWithBasehead({
          ...coords,
          basehead: `${base}...${name}`,
        });
        const touched = (cmp.files ?? [])
          .map(f => f.filename)
          .filter(f => matchesAny(f, paths));
        const last = cmp.commits[cmp.commits.length - 1];
        if (touched.length && last) {
          branches.push({
            name,
            paths: touched,
            lastCommitDate: last.commit.committer?.date ?? EPOCH,
            aheadBy: cmp.ahead_by,
          });
        }
      }
      return { cursor, commits, pullRequests, branches };
    });
  }

  /**
   * The identity that opens a pull request when no user token came with the request: the dedicated authoring
   * App (SCM-GH-2a). It is never the App that Backstage reads with.
   */
  private async authorToken(repo: RepoRef): Promise<string> {
    const author = this.opts.authoring;
    if (!author) {
      throw new NotAllowedError(
        `No author identity is configured for ${repo.host}: pull requests are opened with the requesting user's own GitHub token, or with the App in decisionRecords.authoring.github.app`,
      );
    }
    let secrets: string[] = [];
    try {
      return await author.tokenFor(repo, async bearer => {
        const c = await this.client(
          repo.host,
          `https://${repo.host}/${repo.owner}/${repo.name}`,
          bearer,
        );
        secrets = c.secrets;
        return c.octokit;
      });
    } catch (e) {
      throw this.map(e, secrets);
    }
  }

  private async defaultBranchOf(repo: RepoRef): Promise<string> {
    return repo.defaultBranch ?? (await this.repoJson(repo)).default_branch;
  }

  /**
   * Whether the credential that would open the pull request can write to the repository (BE-AUTH-11). The user's
   * own token is asked what it may do on the repository; the authoring App is asked for a token limited to
   * contents and pull requests, which GitHub refuses when the installation is read-only or absent. The reader's
   * credentials never write (SCM-GH-2a), so they are never asked.
   */
  async canOpenPullRequests(
    repo: RepoRef,
    userToken?: string,
  ): Promise<PullRequestAccess> {
    if (userToken) {
      const c = await this.clientFor(repo, userToken);
      const { data } = await this.guard(c.secrets, () =>
        c.octokit.rest.repos.get({ owner: repo.owner, repo: repo.name }),
      );
      return (data as { permissions?: { push?: boolean } }).permissions?.push
        ? { allowed: true }
        : { allowed: false, reason: 'read-only' };
    }
    if (!this.opts.authoring) return { allowed: false, reason: 'no-identity' };
    try {
      await this.authorToken(repo);
      return { allowed: true };
    } catch {
      return { allowed: false, reason: 'read-only' };
    }
  }

  async openPullRequest(
    req: OpenPullRequestRequest,
  ): Promise<OpenPullRequestResult> {
    assertValidPullRequest(req);
    const { repo } = req;
    const author = req.onBehalfOfToken ?? (await this.authorToken(repo));
    const c = await this.clientFor(repo, author);
    const base = req.baseBranch ?? (await this.defaultBranchOf(repo));
    const coords = { owner: repo.owner, repo: repo.name };
    const message = req.coAuthor?.email
      ? `${req.commitMessage}\n\nCo-authored-by: ${req.coAuthor.name} <${req.coAuthor.email}>`
      : req.commitMessage;
    return this.guard(
      c.secrets,
      async () => {
        const { rest } = c.octokit;
        // `{+ref}` and `{+path}` keep their slashes, so the URLs are exactly the documented ones
        const { data: head } = await c.octokit.request(
          'GET /repos/{owner}/{repo}/git/ref/{+ref}',
          { ...coords, ref: `heads/${base}` },
        );
        await rest.git.createRef({
          ...coords,
          ref: `refs/heads/${req.branchName}`,
          sha: (head as { object: { sha: string } }).object.sha,
        });
        for (const f of req.files) {
          let sha: string | undefined;
          try {
            const { data } = await c.octokit.request(
              'GET /repos/{owner}/{repo}/contents/{+path}',
              { ...coords, path: f.path, ref: req.branchName },
            );
            if (Array.isArray(data)) {
              throw new InputError(`"${f.path}" is a folder, not a file`);
            }
            sha = (data as { sha: string }).sha;
          } catch (e) {
            if ((e as { status?: number }).status !== 404) throw e;
          }
          await c.octokit.request(
            'PUT /repos/{owner}/{repo}/contents/{+path}',
            {
              ...coords,
              path: f.path,
              message,
              content: Buffer.from(f.content, 'utf8').toString('base64'),
              branch: req.branchName,
              sha,
            },
          );
        }
        const { data: pr } = await rest.pulls.create({
          ...coords,
          title: req.title,
          body: req.body,
          head: req.branchName,
          base,
        });
        if (req.reviewers?.users?.length || req.reviewers?.teams?.length) {
          await rest.pulls.requestReviewers({
            ...coords,
            pull_number: pr.number,
            reviewers: req.reviewers.users,
            team_reviewers: req.reviewers.teams,
          });
        }
        return { url: pr.html_url, number: pr.number, branch: req.branchName };
      },
      [author],
    );
  }

  verifyWebhook(
    req: RawWebhookRequest,
    secrets: string[],
  ): WebhookVerification {
    if (req.rawBody.length > LIMITS.webhookBodyBytes) {
      return { ok: false, reason: 'too-large' };
    }
    const h = lower(req.headers);
    const given = h['x-hub-signature-256'];
    if (!given) return { ok: false, reason: 'missing-signature' };
    const got = Buffer.from(given);
    const valid = secrets.filter(s => {
      const want = Buffer.from(
        `sha256=${createHmac('sha256', s).update(req.rawBody).digest('hex')}`,
      );
      return want.length === got.length && timingSafeEqual(want, got);
    });
    if (!valid.length) return { ok: false, reason: 'bad-signature' };
    const deliveryId = h['x-github-delivery'];
    return deliveryId
      ? { ok: true, deliveryId }
      : { ok: false, reason: 'unsupported' };
  }

  toRepoEvent(
    payload: unknown,
    headers: Record<string, string>,
  ): RepoEvent | undefined {
    const event = lower(headers)['x-github-event'];
    const parsed = eventSchema.safeParse(payload);
    if (!event || !parsed.success) return undefined;
    const { repository: r, commits, pull_request: pr, issue } = parsed.data;
    const repo: RepoRef = {
      scm: 'github',
      host: new URL(r.html_url).host,
      owner: r.owner.login,
      name: r.name,
    };
    switch (event) {
      case 'push':
        return {
          type: 'push',
          repo,
          changedPaths: [
            ...new Set(
              commits.flatMap(c => [...c.added, ...c.modified, ...c.removed]),
            ),
          ],
        };
      case 'pull_request':
        return pr && { type: 'pull_request', repo, prNumber: pr.number };
      case 'pull_request_review':
        return pr && { type: 'review', repo, prNumber: pr.number };
      case 'pull_request_review_comment':
        return pr && { type: 'comment', repo, prNumber: pr.number };
      case 'issue_comment':
        return issue?.pull_request
          ? { type: 'comment', repo, prNumber: issue.number }
          : undefined;
      default:
        return undefined;
    }
  }

  private clientFor(repo: RepoRef, token?: string): Promise<Client> {
    return this.client(
      repo.host,
      `https://${repo.host}/${repo.owner}/${repo.name}`,
      token,
    );
  }

  /** An Octokit whose every request goes through the host's gate (SCM-ALL-3 … SCM-ALL-5). */
  private async client(
    host: string,
    url: string,
    override?: string,
  ): Promise<Client> {
    const integration = this.opts.integrations.github.byHost(host);
    if (!integration) {
      throw new NotAllowedError(
        `No GitHub integration is configured for ${host}`,
      );
    }
    const secrets = secretsOf(integration.config);
    if (override) secrets.push(override);
    let token = override;
    if (!token) {
      try {
        token = (await this.credentials.getCredentials({ url })).token;
      } catch (e) {
        throw redactError(e, secrets);
      }
    }
    const octokit = new Octokit({
      auth: token,
      baseUrl: integration.config.apiBaseUrl,
    });
    const gate = this.gateOf(host);
    const counts = this.countsOf(host);
    octokit.hook.wrap('request', async (request, options) =>
      gate.run(async () => {
        counts.requests++;
        try {
          const res = await request(options);
          noteRateLimit(counts, res.headers);
          return res;
        } catch (e) {
          counts.failures++;
          noteRateLimit(
            counts,
            (e as { response?: { headers?: Record<string, unknown> } }).response
              ?.headers,
          );
          throw e;
        }
      }),
    );
    return { octokit, secrets, authenticated: Boolean(token) };
  }

  /** What each host has been asked since the process started, and its last reported rate limit (SCM-ALL-14). */
  usage(): HostUsage[] {
    return [...this.counts].map(([host, c]) => ({
      host,
      requests: c.requests,
      failures: c.failures,
      ...this.gateOf(host).stats(),
      ...(c.rateLimit ? { rateLimit: c.rateLimit } : {}),
    }));
  }

  private countsOf(host: string): HostCounts {
    let counts = this.counts.get(host);
    if (!counts) {
      counts = { requests: 0, failures: 0 };
      this.counts.set(host, counts);
    }
    return counts;
  }

  private gateOf(host: string): HostGate {
    let gate = this.gates.get(host);
    if (!gate) {
      gate = this.opts.gateFor?.(host) ?? new HostGate();
      this.gates.set(host, gate);
    }
    return gate;
  }

  private async guard<T>(
    secrets: string[],
    fn: () => Promise<T>,
    extra: string[] = [],
  ): Promise<T> {
    try {
      return await fn();
    } catch (e) {
      throw this.map(e, [...secrets, ...extra]);
    }
  }

  /** Redacted errors: 404 → NotFoundError, 401/403 → NotAllowedError, others keep their message. */
  private map(e: unknown, secrets: string[]): Error {
    if (e instanceof InputError) return e;
    const status = (e as { status?: number }).status;
    const clean = redactError(e, secrets);
    if (status === 404) return new NotFoundError(clean.message);
    if (status === 401 || status === 403) {
      return new NotAllowedError(clean.message);
    }
    return clean;
  }
}
