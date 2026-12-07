import { ConfigReader } from '@backstage/config';
import { Octokit } from '@octokit/rest';
import { HttpResponse, http } from 'msw';
import { setupServer } from 'msw/node';
import { readSnapshot } from './insightsReader';

void ConfigReader;
const API = 'https://api.github.com/repos/acme/arch';
const NOW = new Date('2026-12-01T00:00:00Z');
const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const read = (windowDays = 90) =>
  readSnapshot({
    octokit: new Octokit({ baseUrl: 'https://api.github.com' }),
    coords: { owner: 'acme', repo: 'arch' },
    defaultBranch: 'main',
    headSha: 'head1',
    windowDays,
    now: NOW,
    hash: l => `#${l}`,
  });

type Json = Record<string, unknown> | Array<unknown>;
const get = (path: string, body: Json | ((url: URL) => Json)) =>
  http.get(`${API}${path}`, ({ request }) =>
    HttpResponse.json(
      typeof body === 'function' ? body(new URL(request.url)) : body,
    ),
  );

const pull = (n: number, over: Record<string, unknown> = {}) => ({
  number: n,
  state: 'open',
  created_at: '2026-11-20T00:00:00Z',
  merged_at: null,
  user: { login: 'author' },
  ...over,
});
const review = (login: string, state: string, at: string | null) => ({
  user: { login },
  state,
  submitted_at: at,
});

const fixture = (over: Record<string, Json | ((u: URL) => Json)> = {}) => {
  const routes: Record<string, Json | ((u: URL) => Json)> = {
    '/pulls': [
      pull(1, { state: 'closed', merged_at: '2026-11-22T00:00:00Z' }),
      pull(2, { state: 'closed' }),
      pull(3),
    ],
    '/pulls/1/reviews': [
      review('author', 'COMMENTED', '2026-11-20T01:00:00Z'),
      review('bob', 'COMMENTED', '2026-11-20T05:00:00Z'),
      review('carol', 'APPROVED', '2026-11-20T09:00:00Z'),
      review('dave', 'APPROVED', '2026-11-20T08:00:00Z'),
      review('pending', 'COMMENTED', null),
    ],
    '/pulls/2/reviews': [],
    '/pulls/3/reviews': [],
    '/actions/runs': {
      workflow_runs: [
        {
          head_branch: 'main',
          conclusion: 'success',
          run_attempt: 2,
          run_started_at: '2026-11-30T00:00:00Z',
          created_at: '2026-11-29T23:59:00Z',
          updated_at: '2026-11-30T00:10:00Z',
        },
        {
          head_branch: null,
          conclusion: 'failure',
          run_attempt: null,
          run_started_at: null,
          created_at: '2026-11-28T00:00:00Z',
          updated_at: '2026-11-28T00:05:00Z',
        },
        {
          head_branch: 'main',
          conclusion: null,
          updated_at: 'x',
          created_at: 'x',
        },
      ],
    },
    '/commits/head1/check-runs': {
      check_runs: [
        { name: 'unit tests', conclusion: 'success' },
        { name: 'running', conclusion: null },
      ],
    },
    '/branches': [
      { name: 'main', commit: { sha: 's-main' } },
      { name: 'feature/x', commit: { sha: 's-x' } },
      { name: 'fix', commit: { sha: 's-fix' } },
      { name: 'odd', commit: { sha: 's-odd' } },
    ],
    '/commits/s-x': { commit: { committer: { date: '2026-11-10T00:00:00Z' } } },
    '/commits/s-fix': {
      commit: { committer: null, author: { date: '2026-10-01T00:00:00Z' } },
    },
    '/compare/head1...s-x': { ahead_by: 2 },
    '/compare/head1...s-fix': { ahead_by: 0 },
    '/commits/s-odd': { commit: {} },
    '/compare/head1...s-odd': { ahead_by: 0 },
    '/commits': [
      {
        sha: 'c1',
        author: { login: 'ann' },
        commit: { author: { name: 'A', date: '2026-11-30T00:00:00Z' } },
      },
      {
        sha: 'c2',
        author: null,
        commit: { author: { name: 'Bob B', date: '2026-11-29T00:00:00Z' } },
      },
      { sha: 'c3', author: null, commit: { author: null } },
    ],
    '/commits/c1': {
      files: [{ filename: 'src/a.ts' }, { filename: 'src/gone.ts' }],
    },
    '/commits/c2': {},
    '/commits/c3': { files: [{ filename: 'src/a.ts' }] },
    '/releases': [
      { published_at: '2026-11-20T00:00:00Z' },
      { published_at: null },
    ],
    '/git/trees/head1': {
      tree: [
        { path: 'src/a.ts', type: 'blob', size: 120 },
        { path: 'src', type: 'tree' },
        { path: 'src/other.ts', type: 'blob', size: 9 },
        { path: 'src/nosize.ts', type: 'blob' },
        { type: 'blob', size: 3 },
      ],
    },
    ...over,
  };
  server.use(...Object.entries(routes).map(([p, b]) => get(p, b)));
};

describe('readSnapshot', () => {
  it('T-REP-1 reads pull requests with first review and approval times, ignoring the author and pending reviews', async () => {
    fixture();
    const s = await read();
    expect(s.pulls).toEqual([
      {
        number: 1,
        state: 'merged',
        openedAt: '2026-11-20T00:00:00Z',
        firstReviewAt: '2026-11-20T05:00:00Z',
        approvedAt: '2026-11-20T08:00:00Z',
        mergedAt: '2026-11-22T00:00:00Z',
      },
      { number: 2, state: 'closed', openedAt: '2026-11-20T00:00:00Z' },
      { number: 3, state: 'open', openedAt: '2026-11-20T00:00:00Z' },
    ]);
  });

  it('T-REP-2 reads finished workflow runs and check runs, with defaults for missing fields', async () => {
    fixture();
    const s = await read();
    expect(s.workflowRuns).toEqual([
      {
        branch: 'main',
        conclusion: 'success',
        attempt: 2,
        startedAt: '2026-11-30T00:00:00Z',
        completedAt: '2026-11-30T00:10:00Z',
      },
      {
        branch: 'main',
        conclusion: 'failure',
        attempt: 1,
        startedAt: '2026-11-28T00:00:00Z',
        completedAt: '2026-11-28T00:05:00Z',
      },
    ]);
    expect(s.checkRuns).toEqual([
      { name: 'unit tests', conclusion: 'success' },
    ]);
  });

  it('T-REP-3 reads the age and lead of each branch other than the default, and the releases', async () => {
    fixture();
    const s = await read();
    expect(s.branches).toEqual([
      { name: 'feature/x', lastCommitAt: '2026-11-10T00:00:00Z', aheadBy: 2 },
      { name: 'fix', lastCommitAt: '2026-10-01T00:00:00Z', aheadBy: 0 },
      { name: 'odd', lastCommitAt: '1970-01-01T00:00:00.000Z', aheadBy: 0 },
    ]);
    expect(s.releases).toEqual([{ publishedAt: '2026-11-20T00:00:00Z' }]);
  });

  it('T-REP-4 hashes every author, so no login is in the snapshot', async () => {
    fixture();
    const s = await read();
    expect(s.commits.map(c => c.author)).toEqual([
      '#ann',
      '#Bob B',
      '#unknown',
    ]);
    expect(JSON.stringify(s)).not.toMatch(/:"(ann|bob|carol|dave|author)"/);
  });

  it('T-REP-5 lists files for the newest commits and sizes only for the files that changed', async () => {
    fixture();
    const s = await read();
    expect(s.commits[0].files).toEqual(['src/a.ts', 'src/gone.ts']);
    expect(s.commits[1].files).toEqual([]);
    expect(s.fileSizes).toEqual({ 'src/a.ts': 120 });
  });

  it('T-REP-6 reads no tree when no commit changed a file', async () => {
    fixture({ '/commits': [], '/git/trees/head1': { tree: [] } });
    const s = await read();
    expect(s.commits).toEqual([]);
    expect(s.fileSizes).toEqual({});
  });

  it('T-REP-6 stops at the commit page limit, the branch limit and the file-list limit', async () => {
    const page = (n: number) =>
      Array.from({ length: 100 }, (_, i) => ({
        sha: `p${n}-${i}`,
        author: { login: 'ann' },
        commit: { author: { date: '2026-11-30T00:00:00Z' } },
      }));
    const seen: number[] = [];
    const many = Array.from({ length: 30 + 5 }, (_, i) => ({
      name: `b${i}`,
      commit: { sha: `sb${i}` },
    }));
    const extra: Record<string, Json> = {};
    many.slice(0, 30).forEach((_b, i) => {
      extra[`/commits/sb${i}`] = {
        commit: { committer: { date: '2026-11-10T00:00:00Z' } },
      };
      extra[`/compare/head1...sb${i}`] = { ahead_by: 1 };
    });
    for (let n = 1; n <= 3; n++) {
      for (let i = 0; i < 50; i++) {
        extra[`/commits/p${n}-${i}`] = { files: [{ filename: 'src/a.ts' }] };
      }
    }
    fixture({
      '/branches': many,
      '/commits': u => {
        seen.push(Number(u.searchParams.get('page')));
        return page(Number(u.searchParams.get('page')));
      },
      ...extra,
    });
    const s = await read();
    expect(seen).toEqual([1, 2, 3]);
    expect(s.commits).toHaveLength(300);
    expect(s.commits.filter(c => c.files).length).toBe(50);
    expect(s.branches).toHaveLength(30);
  });
});
