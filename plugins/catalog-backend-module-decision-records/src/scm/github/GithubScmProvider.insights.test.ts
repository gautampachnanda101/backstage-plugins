import { ConfigReader } from '@backstage/config';
import { NotAllowedError } from '@backstage/errors';
import { ScmIntegrations } from '@backstage/integration';
import {
  RepoRef,
  identityHash,
} from '@gpachnanda/plugin-decision-records-node';
import { HttpResponse, http } from 'msw';
import { setupServer } from 'msw/node';
import { GithubScmProvider } from './GithubScmProvider';
import { HostGate } from '../hostGate';

const API = 'https://api.github.com/repos/acme/arch';
const repo: RepoRef = {
  scm: 'github',
  host: 'github.com',
  owner: 'acme',
  name: 'arch',
  defaultBranch: 'main',
};
const make = () =>
  new GithubScmProvider({
    integrations: ScmIntegrations.fromConfig(
      new ConfigReader({
        integrations: {
          github: [{ host: 'github.com', token: 'ghp_t0ken_1234567' }],
        },
      } as ConstructorParameters<typeof ConfigReader>[0]),
    ),
    salt: 'salt',
    gateFor: () => new HostGate({ sleep: async () => undefined }),
  });

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const head = () =>
  http.get(`${API}/commits/main`, () => HttpResponse.text('h'.repeat(40)));

describe('GithubScmProvider repository insights', () => {
  it('T-REP-6 fingerprints the head and the newest pull request update, and says none when there is no pull request', async () => {
    server.use(
      head(),
      http.get(`${API}/pulls`, () =>
        HttpResponse.json([{ updated_at: '2026-11-30T00:00:00Z' }]),
      ),
    );
    await expect(make().getInsightsFingerprint(repo)).resolves.toBe(
      `${'h'.repeat(40)}:2026-11-30T00:00:00Z`,
    );
    server.use(http.get(`${API}/pulls`, () => HttpResponse.json([])));
    await expect(make().getInsightsFingerprint(repo)).resolves.toBe(
      `${'h'.repeat(40)}:none`,
    );
  });

  it('T-REP-6 maps a refusal while fingerprinting to NotAllowedError', async () => {
    server.use(
      head(),
      http.get(`${API}/pulls`, () => HttpResponse.json({}, { status: 403 })),
    );
    await expect(make().getInsightsFingerprint(repo)).rejects.toBeInstanceOf(
      NotAllowedError,
    );
  });

  it('T-REP-1 reads a snapshot of an empty repository, hashing nothing it does not have', async () => {
    const empty = (p: string, body: unknown) =>
      http.get(`${API}${p}`, () => HttpResponse.json(body as object));
    server.use(
      head(),
      empty('/pulls', []),
      empty('/actions/runs', { workflow_runs: [] }),
      empty(`/commits/${'h'.repeat(40)}/check-runs`, { check_runs: [] }),
      empty('/branches', []),
      empty('/commits', []),
      empty('/releases', []),
    );
    const s = await make().getRepositorySnapshot(repo, { windowDays: 90 });
    expect(s).toEqual({
      headSha: 'h'.repeat(40),
      defaultBranch: 'main',
      pulls: [],
      workflowRuns: [],
      checkRuns: [],
      branches: [],
      commits: [],
      releases: [],
      fileSizes: {},
    });
  });

  it('T-REP-4 hashes the author of a commit with the configured salt', async () => {
    const json = (p: string, body: unknown) =>
      http.get(`${API}${p}`, () => HttpResponse.json(body as object));
    server.use(
      head(),
      json('/pulls', []),
      json('/actions/runs', { workflow_runs: [] }),
      json(`/commits/${'h'.repeat(40)}/check-runs`, { check_runs: [] }),
      json('/branches', []),
      json('/commits', [
        {
          sha: 'c1',
          author: { login: 'ann' },
          commit: { author: { date: '2026-11-30T00:00:00Z' } },
        },
      ]),
      json('/commits/c1', { files: [] }),
      json('/releases', []),
    );
    const s = await make().getRepositorySnapshot(repo, { windowDays: 90 });
    expect(s.commits).toEqual([
      {
        author: identityHash('salt', 'github', 'ann'),
        at: '2026-11-30T00:00:00Z',
        files: [],
      },
    ]);
  });

  it('T-REP-1 maps a refusal while reading a snapshot to NotAllowedError, without the token', async () => {
    server.use(
      head(),
      http.get(`${API}/pulls`, () => HttpResponse.json({}, { status: 403 })),
    );
    const e = await make()
      .getRepositorySnapshot(repo, { windowDays: 90 })
      .catch(x => x);
    expect(e).toBeInstanceOf(NotAllowedError);
    expect(String(e.message)).not.toContain('ghp_t0ken');
  });
});
