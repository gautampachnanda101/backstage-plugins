import { execFile } from 'child_process';
import { promises as fs } from 'fs';
import { dirname, join, resolve } from 'path';
import { promisify } from 'util';
import { z } from 'zod';
import {
  DiscoveryTarget,
  OpenPullRequestRequest,
  OpenPullRequestResult,
  RawWebhookRequest,
  RepoActivity,
  RepoEvent,
  RepoRef,
  RepositorySnapshot,
  ScmProvider,
  WebhookVerification,
  assertValidPullRequest,
  identityHash,
  sha256Hex,
} from '@gpachnanda/plugin-decision-records-node';
import { byCodeUnit } from '../scan/byCodeUnit';

const run = promisify(execFile);
const SKIP = new Set(['.git', 'node_modules']);
const FINGERPRINT_EXT = /\.(md|ya?ml|json)$/i;
const EMPTY_SHA = '0'.repeat(40);

const activitySchema = z.object({
  cursor: z.string(),
  commits: z.array(
    z
      .object({
        sha: z.string(),
        path: z.string(),
        authorHash: z.string(),
        date: z.string(),
      })
      .passthrough(),
  ),
  pullRequests: z.array(
    z
      .object({
        number: z.number(),
        url: z.string(),
        state: z.enum(['open', 'merged', 'closed']),
        title: z.string(),
        paths: z.array(z.string()),
        openedAt: z.string(),
        authorHash: z.string(),
        reviewers: z.array(
          z.object({ hash: z.string(), approved: z.boolean() }).passthrough(),
        ),
        approvals: z.number(),
        commentCount: z.number(),
        reviewThreads: z.number(),
        resolvedThreads: z.number(),
        participants: z.number(),
      })
      .passthrough(),
  ),
  branches: z.array(
    z
      .object({
        name: z.string(),
        paths: z.array(z.string()),
        lastCommitDate: z.string(),
      })
      .passthrough(),
  ),
});

const snapshotSchema = z.object({
  headSha: z.string(),
  defaultBranch: z.string(),
  pulls: z.array(
    z.object({
      number: z.number(),
      state: z.enum(['open', 'merged', 'closed']),
      openedAt: z.string(),
      firstReviewAt: z.string().optional(),
      approvedAt: z.string().optional(),
      mergedAt: z.string().optional(),
    }),
  ),
  workflowRuns: z.array(
    z.object({
      branch: z.string(),
      conclusion: z.string(),
      attempt: z.number(),
      startedAt: z.string(),
      completedAt: z.string().optional(),
    }),
  ),
  checkRuns: z.array(z.object({ name: z.string(), conclusion: z.string() })),
  branches: z.array(
    z.object({
      name: z.string(),
      lastCommitAt: z.string(),
      aheadBy: z.number(),
    }),
  ),
  commits: z.array(
    z.object({
      author: z.string(),
      at: z.string(),
      files: z.array(z.string()).optional(),
    }),
  ),
  releases: z.array(z.object({ publishedAt: z.string() })),
  fileSizes: z.record(z.string(), z.number()),
});

const repoMetaSchema = z.object({
  topics: z.array(z.string()).default([]),
  archived: z.boolean().default(false),
  groupPath: z.string().optional(),
  project: z.string().optional(),
});

/** Options of {@link LocalScmProvider}. @public */
export interface LocalScmProviderOptions {
  /** directory containing `<owner>/<name>` checkouts */
  root: string;
  /** where simulated pull requests are written */
  outDir: string;
  /** salt for hashing author names */
  salt: string;
  /** host the repositories pretend to live on (default github.com) */
  hostAlias?: string;
  /** who may see the repositories; when unset a publisher treats them as private */
  visibility?: RepoRef['visibility'];
}

const iso = (s: string) => new Date(s).toISOString().replace('.000Z', 'Z');

/**
 * Serves repositories from disk. Used by the demo and by tests; never registered in production.
 * Git history (when the directory is a git checkout) provides real commit activity; an optional
 * `.activity.json` provides pull request data that a plain checkout cannot contain.
 * @public
 */
export class LocalScmProvider implements ScmProvider {
  readonly type = 'github' as const;
  private readonly host: string;
  private prCounter = 0;

  constructor(private readonly opts: LocalScmProviderOptions) {
    this.host = opts.hostAlias ?? 'github.com';
  }

  supports(host: string): boolean {
    return host === this.host;
  }

  private dir(repo: RepoRef): string {
    return resolve(this.opts.root, repo.owner, repo.name);
  }

  async *listRepositories(
    target: DiscoveryTarget,
    _signal?: AbortSignal,
  ): AsyncIterable<RepoRef> {
    const owner = targetOwner(target);
    let entries;
    try {
      entries = await fs.readdir(join(this.opts.root, owner), {
        withFileTypes: true,
      });
    } catch {
      return;
    }
    for (const e of entries
      .filter(x => x.isDirectory())
      .sort((a, b) => a.name.localeCompare(b.name))) {
      yield {
        scm: 'github',
        host: this.host,
        owner,
        name: e.name,
        ...(this.opts.visibility ? { visibility: this.opts.visibility } : {}),
        defaultBranch: await defaultBranchOf(
          join(this.opts.root, owner, e.name),
        ),
      };
    }
  }

  async getHeadSha(repo: RepoRef): Promise<string> {
    const lines: string[] = [];
    const walk = async (current: string, rel: string): Promise<void> => {
      let entries;
      try {
        entries = await fs.readdir(current, { withFileTypes: true });
      } catch {
        return;
      }
      for (const e of entries) {
        if (SKIP.has(e.name)) continue;
        const abs = join(current, e.name);
        const r = rel ? `${rel}/${e.name}` : e.name;
        if (e.isDirectory()) await walk(abs, r);
        else if (FINGERPRINT_EXT.test(e.name)) {
          const st = await fs.stat(abs);
          lines.push(`${r}:${st.size}:${Math.floor(st.mtimeMs)}`);
        }
      }
    };
    await walk(this.dir(repo), '');
    return lines.length
      ? sha256Hex(lines.sort(byCodeUnit).join('\n')).slice(0, 40)
      : EMPTY_SHA;
  }

  getVisibility(_repo?: RepoRef): Promise<NonNullable<RepoRef['visibility']>> {
    return Promise.resolve(this.opts.visibility ?? 'private');
  }

  async getRepoMetadata(repo: RepoRef) {
    try {
      const raw = JSON.parse(
        await fs.readFile(join(this.dir(repo), '.repo.json'), 'utf8'),
      );
      return repoMetaSchema.parse(raw);
    } catch {
      return { topics: [], archived: false };
    }
  }

  private async fixtureActivity(
    repo: RepoRef,
  ): Promise<RepoActivity | undefined> {
    try {
      return activitySchema.parse(
        JSON.parse(
          await fs.readFile(join(this.dir(repo), '.activity.json'), 'utf8'),
        ),
      ) as RepoActivity;
    } catch {
      return undefined;
    }
  }

  private async gitCommits(
    repo: RepoRef,
    paths: Set<string>,
  ): Promise<{ cursor: string; commits: RepoActivity['commits'] } | undefined> {
    const cwd = this.dir(repo);
    try {
      await fs.stat(join(cwd, '.git'));
      const head = (
        await run('git', ['rev-parse', 'HEAD'], { cwd })
      ).stdout.trim();
      const { stdout } = await run(
        'git',
        [
          'log',
          '--name-only',
          '--no-renames',
          '--pretty=format:%x1e%H%x1f%an%x1f%aI',
        ],
        { cwd, maxBuffer: 256 * 1024 * 1024 },
      );
      const commits: RepoActivity['commits'] = [];
      for (const block of stdout.split('\x1e').filter(Boolean)) {
        const [header, ...files] = block.split('\n');
        const [sha, author, date] = header.split('\x1f');
        for (const path of files.map(f => f.trim()).filter(f => paths.has(f))) {
          commits.push({
            sha,
            path,
            authorHash: identityHash(this.opts.salt, 'github', author),
            date: iso(date),
          });
        }
      }
      return { cursor: head, commits };
    } catch {
      return undefined;
    }
  }

  /** Changes when `.insights.json` does, so the facts are read again only then (MET-REP-2). */
  async getInsightsFingerprint(repo: RepoRef): Promise<string> {
    try {
      return sha256Hex(
        await fs.readFile(join(this.dir(repo), '.insights.json'), 'utf8'),
      );
    } catch {
      throw new Error(`No .insights.json for ${repo.owner}/${repo.name}`);
    }
  }

  /** The demo's repository facts, from an optional `.insights.json` (SCM-LOC-7). */
  async getRepositorySnapshot(
    repo: RepoRef,
    _opts: { windowDays: number },
  ): Promise<RepositorySnapshot> {
    try {
      return snapshotSchema.parse(
        JSON.parse(
          await fs.readFile(join(this.dir(repo), '.insights.json'), 'utf8'),
        ),
      );
    } catch {
      throw new Error(`No valid .insights.json for ${repo.owner}/${repo.name}`);
    }
  }

  async getActivity(
    repo: RepoRef,
    paths: string[],
    _since?: string,
  ): Promise<RepoActivity> {
    const [git, fixture] = await Promise.all([
      this.gitCommits(repo, new Set(paths)),
      this.fixtureActivity(repo),
    ]);
    return {
      cursor: git?.cursor ?? fixture?.cursor ?? '',
      commits: [...(git?.commits ?? []), ...(fixture?.commits ?? [])],
      pullRequests: fixture?.pullRequests ?? [],
      branches: fixture?.branches ?? [],
    };
  }

  async openPullRequest(
    req: OpenPullRequestRequest,
  ): Promise<OpenPullRequestResult> {
    assertValidPullRequest(req);
    const number = ++this.prCounter;
    const base = join(
      this.opts.outDir,
      req.repo.owner,
      req.repo.name,
      req.branchName.replace('/', '-'),
    );
    for (const f of req.files) {
      const target = resolve(base, f.path); // paths were validated as relative and traversal-free
      await fs.mkdir(dirname(target), { recursive: true });
      await fs.writeFile(target, f.content);
    }
    await fs.mkdir(base, { recursive: true });
    await fs.writeFile(
      join(base, 'PULL_REQUEST.md'),
      `# ${req.title}\n\n${req.body}\n\n---\nCommit message: ${req.commitMessage}\n`,
    );
    return {
      url: `https://${req.repo.host}/${req.repo.owner}/${req.repo.name}/pull/${number}`,
      number,
      branch: req.branchName,
    };
  }

  verifyWebhook(
    _req: RawWebhookRequest,
    _secrets: string[],
  ): WebhookVerification {
    return { ok: false, reason: 'unsupported' };
  }

  toRepoEvent(
    _payload?: unknown,
    _headers?: Record<string, string>,
  ): RepoEvent | undefined {
    return undefined;
  }
}

/** The branch a checkout is on, or the one it was fetched from when HEAD is detached; `main` when git cannot say. */
async function defaultBranchOf(cwd: string): Promise<string> {
  try {
    return (
      await run('git', ['symbolic-ref', '--short', 'HEAD'], { cwd })
    ).stdout.trim();
  } catch {
    // detached HEAD, or not a git checkout
  }
  try {
    const refs = (
      await run(
        'git',
        ['for-each-ref', '--format=%(refname:short)', 'refs/remotes/origin'],
        { cwd },
      )
    ).stdout
      .split('\n')
      .map(r => r.trim().replace(/^origin\//, ''))
      .filter(r => r && r !== 'HEAD' && r !== 'origin');
    if (refs.length) return refs[0];
  } catch {
    // not a git checkout
  }
  return 'main';
}

function targetOwner(target: DiscoveryTarget): string {
  switch (target.kind) {
    case 'github-org':
      return target.org;
    case 'gitlab-group':
      return target.group;
    case 'bitbucket-workspace':
      return target.workspace;
    default:
      return target.organization;
  }
}
