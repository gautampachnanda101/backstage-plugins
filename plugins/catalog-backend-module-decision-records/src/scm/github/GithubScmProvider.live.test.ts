import { ConfigReader } from '@backstage/config';
import { NotAllowedError } from '@backstage/errors';
import { ScmIntegrations } from '@backstage/integration';
import { RepoRef } from '@gautampachnanda101/plugin-decision-records-node';
import { GithubScmProvider } from './GithubScmProvider';
import { LiveGithubConfig, liveGithubConfig } from './liveConfig';

/*
 * SCM-ALL-13: an opt-in smoke test against the real GitHub API. It only reads. Run it with `yarn test:live`
 * and LIVE_GITHUB_REPO plus either a GitHub App (organisations) or LIVE_GITHUB_TOKEN (personal accounts).
 * Without them every test below is skipped. No credential is ever printed.
 */
const live = liveGithubConfig(process.env);
const suite = live ? describe : describe.skip;
const need = (): LiveGithubConfig => {
  if (!live) throw new Error('the live test needs LIVE_GITHUB_* variables');
  return live;
};

suite('GitHub (live, read-only)', () => {
  const secret = JSON.stringify(live?.integration ?? {});
  const provider = () =>
    new GithubScmProvider({
      integrations: ScmIntegrations.fromConfig(
        new ConfigReader({
          integrations: { github: [need().integration] },
        } as ConstructorParameters<typeof ConfigReader>[0]),
      ),
      salt: 'live-test-salt',
    });
  const repo = (): RepoRef => ({
    scm: 'github',
    host: 'github.com',
    owner: need().repo.owner,
    name: need().repo.name,
  });

  it('reads the repository, its visibility and its head commit', async () => {
    const p = provider();
    const meta = await p.getRepoMetadata(repo());
    expect(Array.isArray(meta.topics)).toBe(true);
    expect(typeof meta.archived).toBe('boolean');
    expect(['public', 'internal', 'private']).toContain(
      await p.getVisibility(repo()),
    );
    expect(await p.getHeadSha(repo())).toMatch(/^[0-9a-f]{40}$/);
  });

  it('lists the owner’s repositories, organisation or personal', async () => {
    const found: RepoRef[] = [];
    for await (const r of provider().listRepositories({
      kind: 'github-org',
      host: 'github.com',
      org: need().repo.owner,
    })) {
      found.push(r);
      if (found.length >= 3) break;
    }
    expect(found.length).toBeGreaterThan(0);
    expect(found[0]).toMatchObject({ scm: 'github', host: 'github.com' });
  });

  it('reads activity for the record folders with the shape the metrics expect', async () => {
    const paths = (process.env.LIVE_GITHUB_PATHS ?? 'docs').split(',');
    const a = await provider().getActivity(repo(), paths, undefined);
    expect(Number.isNaN(Date.parse(a.cursor))).toBe(false);
    for (const c of a.commits) {
      expect(c.sha).toMatch(/^[0-9a-f]{40}$/);
      expect(c.authorHash).toMatch(/^[0-9a-f]{64}$/);
    }
    for (const pr of a.pullRequests) {
      expect(['open', 'merged', 'closed']).toContain(pr.state);
      expect(pr.reviewThreads).toBeGreaterThanOrEqual(pr.resolvedThreads);
    }
    expect(JSON.stringify(a)).not.toMatch(/@[a-z0-9-]+\.[a-z]{2,}/i);
  });

  it('lists read principals, or is refused when the credential may not see them', async () => {
    const out = await provider()
      .listReadPrincipals(repo())
      .catch(e =>
        e instanceof NotAllowedError
          ? { users: [], teams: [] }
          : Promise.reject(e),
      );
    expect(Array.isArray(out.users)).toBe(true);
    expect(Array.isArray(out.teams)).toBe(true);
  });

  it('never puts a credential in anything it returns', async () => {
    const p = provider();
    const out = JSON.stringify([
      await p.getRepoMetadata(repo()),
      await p.getHeadSha(repo()),
    ]);
    const values = Object.values(need().integration).filter(
      (v): v is string => typeof v === 'string' && v.length > 8,
    );
    for (const value of values) expect(out).not.toContain(value);
    expect(out).not.toContain(secret);
  });
});
