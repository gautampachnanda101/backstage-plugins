import { execFileSync } from 'child_process';
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  rmSync,
  readFileSync,
  existsSync,
} from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { RepoRef } from '@gpachnanda/plugin-decision-records-node';
import { scmProviderContract } from '@gpachnanda/plugin-decision-records-node/testUtils';
import { LocalScmProvider } from './LocalScmProvider';

const repo: RepoRef = {
  scm: 'github',
  host: 'github.com',
  owner: 'acme',
  name: 'architecture',
};
const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, {
    cwd,
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Ada',
      GIT_AUTHOR_EMAIL: 'ada@example.com',
      GIT_COMMITTER_NAME: 'Ada',
      GIT_COMMITTER_EMAIL: 'ada@example.com',
      GIT_AUTHOR_DATE: '2026-11-03T10:00:00Z',
      GIT_COMMITTER_DATE: '2026-11-03T10:00:00Z',
    },
    encoding: 'utf8',
  });

describe('LocalScmProvider', () => {
  let root: string;
  let out: string;
  let provider: LocalScmProvider;
  const dir = () => join(root, 'acme', 'architecture');

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'dr-local-'));
    out = mkdtempSync(join(tmpdir(), 'dr-out-'));
    mkdirSync(join(dir(), 'docs', 'adr'), { recursive: true });
    writeFileSync(join(dir(), 'docs', 'adr', '0001-a.md'), '# A');
    mkdirSync(join(root, 'acme', 'other'), { recursive: true });
    mkdirSync(join(root, 'zeta', 'lib'), { recursive: true });
    provider = new LocalScmProvider({ root, outDir: out, salt: 'salt' });
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
    rmSync(out, { recursive: true, force: true });
  });

  it('T-SCM-LOC-7 reports the configured visibility of the checkouts, and none when it is not set', async () => {
    const first = async (p: LocalScmProvider) => {
      for await (const r of p.listRepositories({
        kind: 'github-org',
        org: 'acme',
      } as never))
        return r;
      return undefined;
    };
    expect((await first(provider))?.name).toBe('architecture');
    expect(await first(provider)).not.toHaveProperty('visibility');
    const told = new LocalScmProvider({
      root,
      outDir: out,
      salt: 's',
      visibility: 'internal',
    });
    expect((await first(told))?.visibility).toBe('internal');
  });

  it('T-SCM-LOC-1 supports only its host alias and is a github-shaped provider', () => {
    expect(provider.type).toBe('github');
    expect(provider.supports('github.com')).toBe(true);
    expect(provider.supports('gitlab.com')).toBe(false);
    expect(
      new LocalScmProvider({
        root,
        outDir: out,
        salt: 's',
        hostAlias: 'git.acme.io',
      }).supports('git.acme.io'),
    ).toBe(true);
  });

  it('T-SCM-LOC-2 lists repositories for an org or for the whole root', async () => {
    const names = async (target: any) => {
      const r: string[] = [];
      for await (const x of provider.listRepositories(target))
        r.push(`${x.owner}/${x.name}`);
      return r.sort();
    };
    expect(
      await names({ kind: 'github-org', host: 'github.com', org: 'acme' }),
    ).toEqual(['acme/architecture', 'acme/other']);
    expect(
      await names({
        kind: 'gitlab-group',
        host: 'github.com',
        group: 'zeta',
        includeSubgroups: false,
      }),
    ).toEqual(['zeta/lib']);
    expect(
      await names({ kind: 'github-org', host: 'github.com', org: 'nobody' }),
    ).toEqual([]);
    expect(
      await names({
        kind: 'bitbucket-workspace',
        host: 'github.com',
        workspace: 'acme',
      }),
    ).toEqual(['acme/architecture', 'acme/other']);
    expect(
      await names({
        kind: 'azure-project',
        host: 'github.com',
        organization: 'zeta',
        project: 'x',
      }),
    ).toEqual(['zeta/lib']);
  });

  it('T-SCM-LOC-2 reports the real default branch of a checkout, so links into it resolve', async () => {
    const branches = async () => {
      const r: Record<string, string> = {};
      for await (const x of provider.listRepositories({
        kind: 'github-org',
        host: 'github.com',
        org: 'acme',
      }))
        r[x.name] = x.defaultBranch!;
      return r;
    };
    // not a git checkout: the usual default
    expect(await branches()).toEqual({ architecture: 'main', other: 'main' });
    // a normal checkout: the branch it is on
    git(dir(), 'init', '-q', '-b', 'trunk');
    git(dir(), 'add', '.');
    git(dir(), 'commit', '-q', '-m', 'first');
    expect((await branches()).architecture).toBe('trunk');
    // a shallow, detached checkout (as the example repositories are): the branch it was fetched from
    git(dir(), 'update-ref', 'refs/remotes/origin/master', 'HEAD');
    git(dir(), 'checkout', '-q', '--detach');
    expect((await branches()).architecture).toBe('master');
    // detached with no remote branch recorded: the usual default
    git(dir(), 'update-ref', '-d', 'refs/remotes/origin/master');
    expect((await branches()).architecture).toBe('main');
  });

  it('T-SCM-LOC-2 the head "sha" changes when a file changes and is stable otherwise', async () => {
    const a = await provider.getHeadSha(repo);
    expect(await provider.getHeadSha(repo)).toBe(a);
    writeFileSync(join(dir(), 'docs', 'adr', '0001-a.md'), '# A changed');
    const b = await provider.getHeadSha(repo);
    expect(b).not.toBe(a);
    writeFileSync(join(dir(), 'docs', 'adr', '0002-b.md'), '# B');
    expect(await provider.getHeadSha(repo)).not.toBe(b);
    expect(a).toMatch(/^[0-9a-f]{40}$/);
  });

  it('T-SCM-LOC-2 the head sha ignores .git, node_modules and non-text files', async () => {
    const a = await provider.getHeadSha(repo);
    mkdirSync(join(dir(), '.git'), { recursive: true });
    mkdirSync(join(dir(), 'node_modules', 'dep'), { recursive: true });
    writeFileSync(join(dir(), '.git', 'index.md'), 'x');
    writeFileSync(join(dir(), 'node_modules', 'dep', 'readme.md'), 'x');
    writeFileSync(join(dir(), 'docs', 'adr', 'diagram.png'), 'png');
    expect(await provider.getHeadSha(repo)).toBe(a);
  });

  it('T-SCM-LOC-2 the head sha of a missing repo is a fixed empty marker', async () => {
    expect(await provider.getHeadSha({ ...repo, name: 'ghost' })).toBe(
      '0'.repeat(40),
    );
  });

  it('T-SCM-LOC-2 visibility is private unless configured, metadata comes from .repo.json', async () => {
    expect(await provider.getVisibility(repo)).toBe('private');
    expect(await provider.getRepoMetadata(repo)).toEqual({
      topics: [],
      archived: false,
    });
    writeFileSync(
      join(dir(), '.repo.json'),
      JSON.stringify({
        topics: ['team-payments'],
        archived: true,
        groupPath: 'fin/pay',
        project: 'P',
      }),
    );
    expect(await provider.getRepoMetadata(repo)).toEqual({
      topics: ['team-payments'],
      archived: true,
      groupPath: 'fin/pay',
      project: 'P',
    });
    writeFileSync(join(dir(), '.repo.json'), '{not json');
    expect(await provider.getRepoMetadata(repo)).toEqual({
      topics: [],
      archived: false,
    });
  });

  describe('activity', () => {
    it('T-SCM-LOC-4 reads .activity.json when present and validates its shape', async () => {
      const activity = {
        cursor: 'c1',
        commits: [
          {
            sha: 'a'.repeat(40),
            path: 'docs/adr/0001-a.md',
            authorHash: 'h',
            date: '2026-11-03T10:00:00Z',
          },
        ],
        pullRequests: [
          {
            number: 7,
            url: 'u',
            state: 'merged',
            title: 't',
            paths: ['docs/adr/0001-a.md'],
            openedAt: '2026-11-01T00:00:00Z',
            authorHash: 'h',
            reviewers: [],
            approvals: 1,
            commentCount: 2,
            reviewThreads: 1,
            resolvedThreads: 1,
            participants: 2,
          },
        ],
        branches: [],
      };
      writeFileSync(join(dir(), '.activity.json'), JSON.stringify(activity));
      const a = await provider.getActivity(
        repo,
        ['docs/adr/0001-a.md'],
        undefined,
      );
      expect(a.pullRequests).toHaveLength(1);
      expect(a.commits).toHaveLength(1);
    });

    it('T-SCM-LOC-4 an invalid .activity.json yields empty activity instead of failing', async () => {
      writeFileSync(join(dir(), '.activity.json'), '{"cursor": 1}');
      expect(await provider.getActivity(repo, [], undefined)).toMatchObject({
        commits: [],
        pullRequests: [],
        branches: [],
      });
      writeFileSync(join(dir(), '.activity.json'), 'garbage');
      expect(await provider.getActivity(repo, [], undefined)).toMatchObject({
        commits: [],
        pullRequests: [],
      });
    });

    it('T-SCM-LOC-4 derives commits from real git history, hashing author names', async () => {
      git(dir(), 'init', '-q', '-b', 'main');
      git(dir(), 'add', '.');
      git(dir(), 'commit', '-q', '-m', 'first');
      writeFileSync(join(dir(), 'docs', 'adr', '0001-a.md'), '# A v2');
      writeFileSync(join(dir(), 'docs', 'adr', '0002-b.md'), '# B');
      git(dir(), 'add', '.');
      git(dir(), 'commit', '-q', '-m', 'second');
      writeFileSync(join(dir(), 'unrelated.txt'), 'x');
      git(dir(), 'add', '.');
      git(dir(), 'commit', '-q', '-m', 'third');
      const a = await provider.getActivity(
        repo,
        ['docs/adr/0001-a.md', 'docs/adr/0002-b.md'],
        undefined,
      );
      const forA = a.commits.filter(c => c.path === 'docs/adr/0001-a.md');
      expect(forA).toHaveLength(2);
      expect(
        a.commits.filter(c => c.path === 'docs/adr/0002-b.md'),
      ).toHaveLength(1);
      expect(a.commits.some(c => c.path === 'unrelated.txt')).toBe(false);
      expect(forA[0].date).toBe('2026-11-03T10:00:00Z');
      expect(forA[0].authorHash).toMatch(/^[0-9a-f]{64}$/);
      expect(JSON.stringify(a)).not.toContain('Ada');
      expect(JSON.stringify(a)).not.toContain('ada@example.com');
      expect(a.cursor).toMatch(/^[0-9a-f]{40}$/);
    });

    it('T-SCM-LOC-4 a directory that is not a git repository has no git activity', async () => {
      expect(
        await provider.getActivity(repo, ['docs/adr/0001-a.md'], undefined),
      ).toMatchObject({ commits: [], pullRequests: [], branches: [] });
    });
  });

  it('T-SCM-LOC-5 openPullRequest writes the files under the out directory and returns a fake URL', async () => {
    const r = await provider.openPullRequest({
      repo,
      branchName: 'adr/0043-x',
      title: 't',
      body: 'b',
      commitMessage: 'm',
      files: [{ path: 'docs/adr/0043-x.md', content: '# X' }],
    });
    expect(r).toMatchObject({ branch: 'adr/0043-x', number: 1 });
    expect(r.url).toContain('github.com/acme/architecture/pull/');
    expect(
      readFileSync(
        join(
          out,
          'acme',
          'architecture',
          'adr-0043-x',
          'docs',
          'adr',
          '0043-x.md',
        ),
        'utf8',
      ),
    ).toBe('# X');
    expect(
      existsSync(
        join(out, 'acme', 'architecture', 'adr-0043-x', 'PULL_REQUEST.md'),
      ),
    ).toBe(true);
    const second = await provider.openPullRequest({
      repo,
      branchName: 'adr/0044-y',
      title: 't',
      body: 'b',
      commitMessage: 'm',
      files: [],
    });
    expect(second.number).toBe(2);
  });

  it('T-SCM-LOC-5 refuses file paths that escape the repository', async () => {
    await expect(
      provider.openPullRequest({
        repo,
        branchName: 'adr/x',
        title: 't',
        body: 'b',
        commitMessage: 'm',
        files: [{ path: '../evil.md', content: 'x' }],
      }),
    ).rejects.toThrow(/path/);
  });

  it('T-SCM-LOC-1 webhooks are unsupported', () => {
    expect(
      provider.verifyWebhook({ headers: {}, rawBody: Buffer.alloc(0) }, []),
    ).toEqual({ ok: false, reason: 'unsupported' });
    expect(provider.toRepoEvent({}, {})).toBeUndefined();
  });

  scmProviderContract('LocalScmProvider', () => ({
    provider: new LocalScmProvider({
      root: mkdtempSync(join(tmpdir(), 'dr-contract-')),
      outDir: mkdtempSync(join(tmpdir(), 'dr-contract-out-')),
      salt: 's',
    }),
    repo,
  }));

  it('T-SCM-LOC-5 returns .insights.json as the repository snapshot and refuses a missing or invalid file', async () => {
    const snapshot = {
      headSha: 'a'.repeat(40),
      defaultBranch: 'main',
      pulls: [],
      workflowRuns: [],
      checkRuns: [],
      branches: [],
      commits: [{ author: 'ada', at: '2026-11-03T10:00:00Z' }],
      releases: [],
      fileSizes: {},
    };
    await expect(provider.getInsightsFingerprint(repo)).rejects.toThrow(
      /insights/,
    );
    await expect(
      provider.getRepositorySnapshot(repo, { windowDays: 30 }),
    ).rejects.toThrow(/insights/);
    writeFileSync(join(dir(), '.insights.json'), '{"headSha":1}');
    await expect(
      provider.getRepositorySnapshot(repo, { windowDays: 30 }),
    ).rejects.toThrow(/insights/);
    writeFileSync(join(dir(), '.insights.json'), JSON.stringify(snapshot));
    const before = await provider.getInsightsFingerprint(repo);
    expect(await provider.getInsightsFingerprint(repo)).toBe(before);
    writeFileSync(
      join(dir(), '.insights.json'),
      JSON.stringify({ ...snapshot, defaultBranch: 'trunk' }),
    );
    expect(await provider.getInsightsFingerprint(repo)).not.toBe(before);
    writeFileSync(join(dir(), '.insights.json'), JSON.stringify(snapshot));
    await expect(
      provider.getRepositorySnapshot(repo, { windowDays: 30 }),
    ).resolves.toEqual(snapshot);
  });
});
