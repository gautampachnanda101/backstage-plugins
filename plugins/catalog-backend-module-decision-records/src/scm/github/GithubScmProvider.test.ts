import { createHmac, generateKeyPairSync } from 'crypto';
import { ConfigReader } from '@backstage/config';
import { InputError, NotAllowedError, NotFoundError } from '@backstage/errors';
import { ScmIntegrations } from '@backstage/integration';
import {
  RepoRef,
  identityHash,
} from '@gpachnanda/plugin-decision-records-node';
import { scmProviderContract } from '@gpachnanda/plugin-decision-records-node/testUtils';
import { HttpResponse, http } from 'msw';
import { setupServer } from 'msw/node';
import { GithubScmProvider, githubWebhookSecrets } from './GithubScmProvider';
import { GithubAppAuthor, privateKeySigner } from './appAuth';
import { HostGate } from '../hostGate';

const TOKEN = 'ghp_reader_token_123456';
const API = 'https://api.github.com';
const repo: RepoRef = {
  scm: 'github',
  host: 'github.com',
  owner: 'acme',
  name: 'arch',
  defaultBranch: 'main',
};
const SALT = 'salt';

const integrations = (
  github: Record<string, unknown>[] = [{ host: 'github.com', token: TOKEN }],
) =>
  ScmIntegrations.fromConfig(
    new ConfigReader({ integrations: { github } } as ConstructorParameters<
      typeof ConfigReader
    >[0]),
  );

const fastGate = () => new HostGate({ sleep: async () => undefined });
const make = (github?: Record<string, unknown>[]) =>
  new GithubScmProvider({
    integrations: integrations(github),
    salt: SALT,
    gateFor: () => fastGate(),
  });

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const repoJson = (over: Record<string, unknown> = {}) => ({
  name: 'arch',
  owner: { login: 'acme' },
  default_branch: 'main',
  visibility: 'private',
  private: true,
  archived: false,
  topics: ['decisions'],
  ...over,
});

scmProviderContract('GithubScmProvider', () => {
  server.use(
    http.get(`${API}/repos/acme/arch`, () => HttpResponse.json(repoJson())),
  );
  return { provider: make(), repo };
});

describe('GithubScmProvider', () => {
  it('T-SCM-ALL-5 supports exactly the hosts that have a GitHub integration', () => {
    const p = make([
      { host: 'github.com', token: TOKEN },
      {
        host: 'ghe.example.com',
        apiBaseUrl: 'https://ghe.example.com/api/v3',
        token: TOKEN,
      },
    ]);
    expect(p.type).toBe('github');
    expect(p.supports('github.com')).toBe(true);
    expect(p.supports('ghe.example.com')).toBe(true);
    expect(p.supports('gitlab.com')).toBe(false);
  });

  it('T-SCM-GH-6 reads with the integration token and sends it nowhere else', async () => {
    const seen: string[] = [];
    server.use(
      http.get(`${API}/repos/acme/arch`, ({ request }) => {
        seen.push(request.headers.get('authorization') ?? '');
        return HttpResponse.json(repoJson());
      }),
    );
    await make().getRepoMetadata(repo);
    expect(seen).toEqual([`token ${TOKEN}`]);
    await expect(
      make().getRepoMetadata({ ...repo, host: 'other.example.com' }),
    ).rejects.toBeInstanceOf(NotAllowedError);
  });

  it('T-SCM-GH-6 reads public data anonymously when the integration has no credentials', async () => {
    server.use(
      http.get(`${API}/repos/acme/arch`, ({ request }) => {
        expect(request.headers.get('authorization')).toBeNull();
        return HttpResponse.json(
          repoJson({ visibility: undefined, private: false }),
        );
      }),
    );
    await expect(
      make([{ host: 'github.com' }]).getVisibility(repo),
    ).resolves.toBe('public');
  });

  it('reads visibility, topics and archived from the repository', async () => {
    server.use(
      http.get(`${API}/repos/acme/arch`, () =>
        HttpResponse.json(
          repoJson({
            visibility: 'internal',
            archived: true,
            topics: undefined,
          }),
        ),
      ),
    );
    const p = make();
    await expect(p.getVisibility(repo)).resolves.toBe('internal');
    await expect(p.getRepoMetadata(repo)).resolves.toEqual({
      topics: [],
      archived: true,
    });
    server.use(
      http.get(`${API}/repos/acme/arch`, () =>
        HttpResponse.json(repoJson({ visibility: undefined })),
      ),
    );
    await expect(p.getVisibility(repo)).resolves.toBe('private');
  });

  it('T-SCM-GH-1 reads the head SHA of the default branch', async () => {
    server.use(
      http.get(`${API}/repos/acme/arch/commits/main`, ({ request }) => {
        expect(request.headers.get('accept')).toBe(
          'application/vnd.github.sha',
        );
        return new HttpResponse('a'.repeat(40));
      }),
    );
    await expect(make().getHeadSha(repo)).resolves.toBe('a'.repeat(40));
  });

  it('T-SCM-ALL-14 counts requests and keeps the rate limit GitHub reports, on a success and on an error', async () => {
    const p = make();
    expect(p.usage()).toEqual([]);
    server.use(
      http.get(
        `${API}/repos/acme/arch/commits/main`,
        () =>
          new HttpResponse('a'.repeat(40), {
            headers: {
              'x-ratelimit-limit': '5000',
              'x-ratelimit-remaining': '4990',
              'x-ratelimit-reset': '1796400000',
            },
          }),
      ),
      http.get(`${API}/repos/acme/arch`, () =>
        HttpResponse.json(
          { message: 'Not Found' },
          {
            status: 404,
            headers: {
              'x-ratelimit-limit': '5000',
              'x-ratelimit-remaining': '4989',
              'x-ratelimit-reset': '1796400000',
            },
          },
        ),
      ),
    );
    await p.getHeadSha(repo);
    expect(p.usage()).toEqual([
      {
        host: 'github.com',
        requests: 1,
        failures: 0,
        retries: 0,
        rateLimited: 0,
        circuitOpen: false,
        rateLimit: {
          limit: 5000,
          remaining: 4990,
          resetAt: '2026-12-04T16:00:00.000Z',
        },
      },
    ]);
    await p.getRepoMetadata({ ...repo, defaultBranch: 'main' }).catch(() => {});
    expect(p.usage()[0]).toMatchObject({
      requests: 2,
      failures: 1,
      rateLimit: { remaining: 4989 },
    });
    // nothing secret is in what is reported
    expect(JSON.stringify(p.usage())).not.toContain(TOKEN);
  });

  it('T-SCM-ALL-14 a response without rate-limit headers leaves the last known limit alone and reports none when there never was one', async () => {
    server.use(
      http.get(
        `${API}/repos/acme/arch/commits/main`,
        () => new HttpResponse('b'.repeat(40)),
      ),
    );
    const p = make();
    await p.getHeadSha(repo);
    expect(p.usage()[0].rateLimit).toBeUndefined();
    // a header that is not a number is ignored too, and a network error is counted as a failed request
    server.use(
      http.get(
        `${API}/repos/acme/arch/commits/main`,
        () =>
          new HttpResponse('c'.repeat(40), {
            headers: { 'x-ratelimit-limit': '5000' },
          }),
      ),
    );
    await p.getHeadSha(repo);
    expect(p.usage()[0].rateLimit).toBeUndefined();
    server.use(
      http.get(`${API}/repos/acme/arch/commits/main`, () =>
        HttpResponse.error(),
      ),
    );
    await p.getHeadSha(repo).catch(() => {});
    expect(p.usage()[0].failures).toBeGreaterThan(0);
  });

  it('T-SCM-GH-1 looks the default branch up when the reference does not carry it', async () => {
    server.use(
      http.get(`${API}/repos/acme/arch`, () =>
        HttpResponse.json(repoJson({ default_branch: 'trunk' })),
      ),
      http.get(
        `${API}/repos/acme/arch/commits/trunk`,
        () => new HttpResponse('b'.repeat(40)),
      ),
    );
    await expect(
      make().getHeadSha({ ...repo, defaultBranch: undefined }),
    ).resolves.toBe('b'.repeat(40));
  });

  it('lists read principals: direct collaborators and teams', async () => {
    server.use(
      http.get(`${API}/repos/acme/arch/teams`, () =>
        HttpResponse.json([{ slug: 'core' }]),
      ),
      http.get(`${API}/repos/acme/arch/collaborators`, ({ request }) => {
        expect(new URL(request.url).searchParams.get('affiliation')).toBe(
          'direct',
        );
        return HttpResponse.json([{ login: 'ann' }]);
      }),
    );
    await expect(make().listReadPrincipals(repo)).resolves.toEqual({
      users: ['ann'],
      teams: ['core'],
    });
  });

  it('returns no principals for a personal repository, where teams do not exist', async () => {
    server.use(
      http.get(`${API}/repos/acme/arch/teams`, () =>
        HttpResponse.json({ message: 'Not Found' }, { status: 404 }),
      ),
      http.get(`${API}/repos/acme/arch/collaborators`, () =>
        HttpResponse.json([{ login: 'ann' }]),
      ),
    );
    await expect(make().listReadPrincipals(repo)).resolves.toEqual({
      users: ['ann'],
      teams: [],
    });
  });

  describe('discovery', () => {
    const target = {
      kind: 'github-org' as const,
      host: 'github.com',
      org: 'acme',
    };
    const list = async (
      p: GithubScmProvider,
      t: Parameters<GithubScmProvider['listRepositories']>[0],
      signal?: AbortSignal,
    ) => {
      const out: RepoRef[] = [];
      for await (const r of p.listRepositories(t, signal)) out.push(r);
      return out;
    };

    it('T-SCM-GH-1 pages through an organisation and filters by topic', async () => {
      server.use(
        http.get(`${API}/orgs/acme/repos`, ({ request }) => {
          const page = new URL(request.url).searchParams.get('page') ?? '1';
          if (page === '1') {
            return HttpResponse.json(
              [
                repoJson({ name: 'a', topics: ['decisions'] }),
                repoJson({ name: 'b', topics: undefined }),
              ],
              {
                headers: {
                  link: `<${API}/orgs/acme/repos?page=2&per_page=100>; rel="next"`,
                },
              },
            );
          }
          return HttpResponse.json([
            repoJson({ name: 'c', topics: ['decisions', 'x'] }),
          ]);
        }),
      );
      const p = make();
      expect((await list(p, target)).map(r => r.name)).toEqual(['a', 'b', 'c']);
      const filtered = await list(p, { ...target, topics: ['decisions'] });
      expect(filtered.map(r => r.name)).toEqual(['a', 'c']);
      expect(filtered[0]).toEqual({
        scm: 'github',
        host: 'github.com',
        owner: 'acme',
        name: 'a',
        defaultBranch: 'main',
        visibility: 'private',
      });
    });

    it('falls back to a personal account when the name is not an organisation', async () => {
      server.use(
        http.get(`${API}/orgs/gautam/repos`, () =>
          HttpResponse.json({ message: 'Not Found' }, { status: 404 }),
        ),
        http.get(`${API}/user`, () =>
          HttpResponse.json({ login: 'someone-else' }),
        ),
        http.get(`${API}/users/gautam/repos`, () =>
          HttpResponse.json([
            repoJson({
              name: 'mine',
              owner: { login: 'gautam' },
              visibility: undefined,
              private: false,
            }),
          ]),
        ),
      );
      const out = await list(make(), { ...target, org: 'gautam' });
      expect(out).toEqual([
        {
          scm: 'github',
          host: 'github.com',
          owner: 'gautam',
          name: 'mine',
          defaultBranch: 'main',
          visibility: 'public',
        },
      ]);
    });

    it('lists every repository, private ones too, when the name is the authenticated user', async () => {
      server.use(
        http.get(`${API}/orgs/gautam/repos`, () =>
          HttpResponse.json({ message: 'Not Found' }, { status: 404 }),
        ),
        http.get(`${API}/user`, () => HttpResponse.json({ login: 'Gautam' })),
        http.get(`${API}/user/repos`, ({ request }) => {
          expect(new URL(request.url).searchParams.get('affiliation')).toBe(
            'owner',
          );
          return HttpResponse.json([
            repoJson({ name: 'secret', owner: { login: 'gautam' } }),
          ]);
        }),
      );
      const out = await list(make(), { ...target, org: 'gautam' });
      expect(out.map(r => [r.name, r.visibility])).toEqual([
        ['secret', 'private'],
      ]);
    });

    it('lists only public repositories of a user when it cannot tell who it is (a GitHub App token), or when anonymous', async () => {
      server.use(
        http.get(`${API}/orgs/gautam/repos`, () =>
          HttpResponse.json({ message: 'Not Found' }, { status: 404 }),
        ),
        http.get(`${API}/user`, () =>
          HttpResponse.json(
            { message: 'Resource not accessible by integration' },
            { status: 403 },
          ),
        ),
        http.get(`${API}/users/gautam/repos`, () =>
          HttpResponse.json([
            repoJson({ name: 'pub', owner: { login: 'gautam' } }),
          ]),
        ),
      );
      expect(
        (await list(make(), { ...target, org: 'gautam' })).map(r => r.name),
      ).toEqual(['pub']);
      expect(
        (
          await list(make([{ host: 'github.com' }]), {
            ...target,
            org: 'gautam',
          })
        ).map(r => r.name),
      ).toEqual(['pub']);
    });

    it('stops when the signal is aborted, and refuses targets of other hosts or kinds', async () => {
      server.use(
        http.get(`${API}/orgs/acme/repos`, () =>
          HttpResponse.json([repoJson()]),
        ),
      );
      const ac = new AbortController();
      ac.abort();
      expect(await list(make(), target, ac.signal)).toEqual([]);
      await expect(
        list(make(), {
          kind: 'gitlab-group',
          host: 'github.com',
          group: 'g',
          includeSubgroups: false,
        }),
      ).rejects.toBeInstanceOf(InputError);
      await expect(
        list(make(), { ...target, host: 'other.example.com' }),
      ).rejects.toBeInstanceOf(NotAllowedError);
    });

    it('passes other errors on', async () => {
      server.use(
        http.get(`${API}/orgs/acme/repos`, () =>
          HttpResponse.json({ message: 'boom' }, { status: 401 }),
        ),
      );
      await expect(list(make(), target)).rejects.toThrow();
    });
  });

  describe('activity', () => {
    const pull = (n: number, over: Record<string, unknown> = {}) => ({
      number: n,
      html_url: `https://github.com/acme/arch/pull/${n}`,
      title: `PR ${n}`,
      state: 'open',
      merged_at: null,
      closed_at: null,
      created_at: '2026-11-01T00:00:00Z',
      updated_at: '2026-11-20T00:00:00Z',
      user: { login: 'ann' },
      ...over,
    });
    const mergedOne = {
      state: 'closed',
      merged_at: '2026-11-05T00:00:00Z',
      closed_at: '2026-11-05T00:00:00Z',
      updated_at: '2026-11-05T00:00:00Z',
    };
    const seen: Record<string, string | null> = {};
    const install = () =>
      server.use(
        http.get(`${API}/repos/acme/arch/commits`, ({ request }) => {
          const u = new URL(request.url);
          seen.path = u.searchParams.get('path');
          seen.since = u.searchParams.get('since');
          return HttpResponse.json([
            {
              sha: 'c1',
              commit: { author: { date: '2026-11-03T00:00:00Z', name: 'Ann' } },
              author: { login: 'ann' },
            },
            {
              sha: 'c2',
              commit: {
                author: { date: '2026-11-02T00:00:00Z', name: 'Bob Builder' },
              },
              author: null,
            },
            {
              sha: 'c3',
              commit: { author: { date: '2026-11-01T00:00:00Z', name: 'Cy' } },
              author: { login: 'cy' },
            },
          ]);
        }),
        http.get(`${API}/repos/acme/arch/pulls`, ({ request }) => {
          const u = new URL(request.url);
          seen.state = u.searchParams.get('state');
          return HttpResponse.json([
            pull(2),
            pull(3, { updated_at: '2026-11-19T00:00:00Z' }),
            pull(1, {
              state: 'closed',
              merged_at: '2026-11-05T00:00:00Z',
              closed_at: '2026-11-05T00:00:00Z',
              updated_at: '2026-11-05T00:00:00Z',
            }),
            pull(9, {
              state: 'closed',
              closed_at: '2026-09-01T00:00:00Z',
              updated_at: '2026-09-01T00:00:00Z',
            }),
          ]);
        }),
        http.get(`${API}/repos/acme/arch/pulls/1/files`, () =>
          HttpResponse.json([{ filename: 'docs/adr/0001.md' }]),
        ),
        http.get(`${API}/repos/acme/arch/pulls/2/files`, () =>
          HttpResponse.json([
            { filename: 'docs/adr/0002.md' },
            { filename: 'src/x.ts' },
          ]),
        ),
        http.get(`${API}/repos/acme/arch/pulls/3/files`, () =>
          HttpResponse.json([{ filename: 'src/y.ts' }]),
        ),
        http.get(`${API}/repos/acme/arch/pulls/1`, () =>
          HttpResponse.json({
            ...pull(1, mergedOne),
            comments: 1,
            review_comments: 2,
          }),
        ),
        http.get(`${API}/repos/acme/arch/pulls/2`, () =>
          HttpResponse.json({ ...pull(2), comments: 0, review_comments: 3 }),
        ),
        http.get(`${API}/repos/acme/arch/pulls/1/reviews`, () =>
          HttpResponse.json([
            {
              user: { login: 'bob' },
              state: 'COMMENTED',
              submitted_at: '2026-11-02T00:00:00Z',
            },
            {
              user: { login: 'bob' },
              state: 'APPROVED',
              submitted_at: '2026-11-04T00:00:00Z',
            },
            {
              user: { login: 'ann' },
              state: 'COMMENTED',
              submitted_at: '2026-11-01T12:00:00Z',
            },
            {
              user: null,
              state: 'COMMENTED',
              submitted_at: '2026-11-01T13:00:00Z',
            },
          ]),
        ),
        http.get(`${API}/repos/acme/arch/pulls/2/reviews`, () =>
          HttpResponse.json([]),
        ),
        http.post(`${API}/graphql`, async ({ request }) => {
          const body = (await request.json()) as {
            variables: { number: number };
          };
          const nodes =
            body.variables.number === 2
              ? [{ isResolved: true }, { isResolved: false }]
              : [];
          return HttpResponse.json({
            data: {
              repository: {
                pullRequest: {
                  reviewThreads: { totalCount: nodes.length, nodes },
                },
              },
            },
          });
        }),
        http.get(`${API}/repos/acme/arch/branches`, () =>
          HttpResponse.json([
            { name: 'main' },
            { name: 'adr/old' },
            { name: 'docs/none' },
          ]),
        ),
        http.get(`${API}/repos/acme/arch/compare/main...adr%2Fold`, () =>
          HttpResponse.json({
            ahead_by: 2,
            files: [{ filename: 'docs/adr/0003.md' }],
            commits: [
              { commit: { committer: { date: '2026-08-01T00:00:00Z' } } },
              { commit: { committer: { date: '2026-08-02T00:00:00Z' } } },
            ],
          }),
        ),
        http.get(`${API}/repos/acme/arch/compare/main...docs%2Fnone`, () =>
          HttpResponse.json({
            ahead_by: 1,
            files: [{ filename: 'README.md' }],
            commits: [
              { commit: { committer: { date: '2026-08-03T00:00:00Z' } } },
            ],
          }),
        ),
      );

    it('T-SCM-GH-1 maps commits, pull requests and branches to RepoActivity', async () => {
      install();
      const a = await make().getActivity(
        repo,
        ['docs/adr'],
        '2026-10-01T00:00:00Z',
      );
      expect(seen).toEqual({
        path: 'docs/adr',
        since: '2026-10-01T00:00:00Z',
        state: 'all',
      });
      const h = (login: string) => identityHash(SALT, 'github', login);
      expect(a.commits.map(c => [c.sha, c.path, c.authorHash, c.date])).toEqual(
        [
          ['c1', 'docs/adr', h('ann'), '2026-11-03T00:00:00Z'],
          ['c2', 'docs/adr', h('Bob Builder'), '2026-11-02T00:00:00Z'],
          ['c3', 'docs/adr', h('cy'), '2026-11-01T00:00:00Z'],
        ],
      );
      expect(a.pullRequests.map(p => [p.number, p.state, p.paths])).toEqual([
        [2, 'open', ['docs/adr/0002.md']],
        [1, 'merged', ['docs/adr/0001.md']],
      ]);
      const [open, merged] = a.pullRequests;
      expect(open).toMatchObject({
        url: 'https://github.com/acme/arch/pull/2',
        title: 'PR 2',
        openedAt: '2026-11-01T00:00:00Z',
        authorHash: h('ann'),
        commentCount: 3,
        reviewThreads: 2,
        resolvedThreads: 1,
        approvals: 0,
        reviewers: [],
        participants: 1,
      });
      expect(merged).toMatchObject({
        mergedAt: '2026-11-05T00:00:00Z',
        closedAt: '2026-11-05T00:00:00Z',
        firstReviewAt: '2026-11-02T00:00:00Z',
        approvals: 1,
        commentCount: 3,
        participants: 2,
        reviewers: [{ hash: h('bob'), approved: true }],
      });
      expect(a.branches).toEqual([
        {
          name: 'adr/old',
          paths: ['docs/adr/0003.md'],
          lastCommitDate: '2026-08-02T00:00:00Z',
          aheadBy: 2,
        },
      ]);
      expect(Number.isNaN(Date.parse(a.cursor))).toBe(false);
      // NODE-ACT-3: nothing but counts and metadata
      expect(JSON.stringify(a)).not.toMatch(/email|diff|body/i);
    });

    const author = (login: string | null) => ({
      author: login ? { login } : null,
    });
    const withComments = () =>
      server.use(
        http.post(`${API}/graphql`, async ({ request }) => {
          const { variables } = (await request.json()) as {
            variables: { number: number };
          };
          return HttpResponse.json({
            data: {
              repository: {
                pullRequest:
                  variables.number === 1
                    ? {
                        comments: {
                          nodes: [author('bob'), author('bob'), author(null)],
                        },
                        reviewThreads: {
                          totalCount: 2,
                          nodes: [
                            {
                              isResolved: true,
                              comments: {
                                nodes: [author('ann'), author('bob')],
                              },
                            },
                            {
                              isResolved: false,
                              comments: { nodes: [author('ann')] },
                            },
                          ],
                        },
                      }
                    : { reviewThreads: { totalCount: 0, nodes: [] } },
              },
            },
          });
        }),
      );
    const withLogins = (showLogins?: boolean) =>
      new GithubScmProvider({
        integrations: integrations(),
        salt: SALT,
        gateFor: () => fastGate(),
        showLogins,
      });

    it('T-SCM-GH-14 reads who commented from the review thread request, with no request per comment, and sets no login by default', async () => {
      install();
      withComments();
      const a = await make().getActivity(
        repo,
        ['docs/adr'],
        '2026-10-01T00:00:00Z',
      );
      const h = (login: string) => identityHash(SALT, 'github', login);
      const merged = a.pullRequests.find(p => p.number === 1);
      expect(merged?.commenters).toEqual([
        { hash: h('bob'), reviewComments: 1, conversationComments: 2 },
        { hash: h('ann'), reviewComments: 2, conversationComments: 0 },
      ]);
      expect(a.pullRequests.find(p => p.number === 2)?.commenters).toEqual([]);
      // T-NODE-ACT-3: no clear login anywhere while showLogins is off
      expect(JSON.stringify(a)).not.toMatch(/"(author|reviewer)?[Ll]ogin"/);
    });

    it('T-NODE-ACT-3 with showLogins on, the author, reviewers, commenters and commit authors carry their login next to the same hash', async () => {
      install();
      withComments();
      const a = await withLogins(true).getActivity(
        repo,
        ['docs/adr'],
        '2026-10-01T00:00:00Z',
      );
      const h = (login: string) => identityHash(SALT, 'github', login);
      const merged = a.pullRequests.find(p => p.number === 1);
      expect(merged?.authorLogin).toBe('ann');
      expect(merged?.authorHash).toBe(h('ann'));
      expect(merged?.reviewers).toEqual([
        { hash: h('bob'), login: 'bob', approved: true },
      ]);
      expect(merged?.commenters).toEqual([
        {
          hash: h('bob'),
          login: 'bob',
          reviewComments: 1,
          conversationComments: 2,
        },
        {
          hash: h('ann'),
          login: 'ann',
          reviewComments: 2,
          conversationComments: 0,
        },
      ]);
      expect(a.commits.map(c => c.authorLogin)).toEqual([
        'ann',
        undefined,
        'cy',
      ]);
      expect(JSON.stringify(a)).not.toMatch(/email|diff|body/i);
    });

    it('T-NODE-ACT-3 showLogins false behaves as the default', async () => {
      install();
      withComments();
      const a = await withLogins(false).getActivity(
        repo,
        ['docs/adr'],
        '2026-10-01T00:00:00Z',
      );
      expect(JSON.stringify(a)).not.toMatch(/"(author|reviewer)?[Ll]ogin"/);
    });

    it('treats a pull request with no review thread data as having none', async () => {
      install();
      server.use(
        http.post(`${API}/graphql`, () =>
          HttpResponse.json({ data: { repository: { pullRequest: null } } }),
        ),
      );
      const a = await make().getActivity(
        repo,
        ['docs/adr'],
        '2026-10-01T00:00:00Z',
      );
      expect(
        a.pullRequests.every(
          p => p.reviewThreads === 0 && p.resolvedThreads === 0,
        ),
      ).toBe(true);
    });

    it('reads everything when there is no cursor, and a record file path matches exactly', async () => {
      server.use(
        http.get(`${API}/repos/acme/arch/commits`, ({ request }) => {
          expect(new URL(request.url).searchParams.has('since')).toBe(false);
          return HttpResponse.json([]);
        }),
        http.get(`${API}/repos/acme/arch/pulls`, () =>
          HttpResponse.json([
            { ...pull(5), updated_at: '2026-01-01T00:00:00Z' },
          ]),
        ),
        http.get(`${API}/repos/acme/arch/pulls/5/files`, () =>
          HttpResponse.json([{ filename: 'docs/adr/0001.md' }]),
        ),
        http.get(`${API}/repos/acme/arch/pulls/5`, () =>
          HttpResponse.json({ ...pull(5), comments: 0, review_comments: 0 }),
        ),
        http.get(`${API}/repos/acme/arch/pulls/5/reviews`, () =>
          HttpResponse.json([]),
        ),
        http.post(`${API}/graphql`, () =>
          HttpResponse.json({
            data: {
              repository: {
                pullRequest: { reviewThreads: { totalCount: 0, nodes: [] } },
              },
            },
          }),
        ),
        http.get(`${API}/repos/acme/arch/branches`, () =>
          HttpResponse.json([{ name: 'main' }]),
        ),
      );
      const a = await make().getActivity(
        repo,
        ['docs/adr/0001.md', 'docs/adr/'],
        undefined,
      );
      expect(a.pullRequests.map(p => p.number)).toEqual([5]);
      expect(a.commits).toEqual([]);
    });

    it('handles a pull request with no author and no review activity', async () => {
      server.use(
        http.get(`${API}/repos/acme/arch/commits`, () =>
          HttpResponse.json([
            { sha: 'z', commit: { author: null }, author: null },
          ]),
        ),
        http.get(`${API}/repos/acme/arch/pulls`, () =>
          HttpResponse.json([{ ...pull(7), user: null }]),
        ),
        http.get(`${API}/repos/acme/arch/pulls/7/files`, () =>
          HttpResponse.json([{ filename: 'docs/adr/x.md' }]),
        ),
        http.get(`${API}/repos/acme/arch/pulls/7`, () =>
          HttpResponse.json({ ...pull(7), user: null }),
        ),
        http.get(`${API}/repos/acme/arch/pulls/7/reviews`, () =>
          HttpResponse.json([]),
        ),
        http.post(`${API}/graphql`, () =>
          HttpResponse.json({
            data: {
              repository: {
                pullRequest: { reviewThreads: { totalCount: 0, nodes: [] } },
              },
            },
          }),
        ),
        http.get(`${API}/repos/acme/arch/branches`, () =>
          HttpResponse.json([]),
        ),
      );
      const a = await make().getActivity(repo, ['docs/adr'], undefined);
      expect(a.commits[0].authorHash).toBe(
        identityHash(SALT, 'github', 'unknown'),
      );
      expect(a.commits[0].date).toBe('1970-01-01T00:00:00.000Z');
      expect(a.pullRequests[0]).toMatchObject({
        commentCount: 0,
        participants: 0,
        authorHash: identityHash(SALT, 'github', 'unknown'),
      });
    });

    it('compares at most 50 branches', async () => {
      const compared: string[] = [];
      server.use(
        http.get(`${API}/repos/acme/arch/commits`, () => HttpResponse.json([])),
        http.get(`${API}/repos/acme/arch/pulls`, () => HttpResponse.json([])),
        http.get(`${API}/repos/acme/arch/branches`, () =>
          HttpResponse.json(
            Array.from({ length: 70 }, (_, i) => ({ name: `b${i}` })),
          ),
        ),
        http.get(`${API}/repos/acme/arch/compare/:range`, ({ params }) => {
          compared.push(String(params.range));
          return HttpResponse.json({ ahead_by: 0, files: [], commits: [] });
        }),
      );
      await make().getActivity(repo, ['docs/adr'], undefined);
      expect(compared).toHaveLength(50);
    });
  });

  describe('openPullRequest', () => {
    const req = {
      repo,
      branchName: 'adr/0007-use-kafka',
      title: 'ADR 7',
      body: 'Please review',
      commitMessage: 'Add ADR 7',
      files: [
        { path: 'docs/adr/0007.md', content: '# 7' },
        { path: 'docs/adr/0006.md', content: '# 6 changed' },
      ],
      reviewers: { users: ['ann'], teams: ['core'] },
      coAuthor: { name: 'Ann', email: 'ann@example.com' },
      onBehalfOfToken: 'ghu_user_token_987654',
    };

    it('T-SCM-GH-2 creates the branch, commits each file, opens the PR and requests reviewers - and never writes the default branch', async () => {
      const calls: string[] = [];
      const auth: string[] = [];
      server.use(
        http.get(`${API}/repos/acme/arch`, () => HttpResponse.json(repoJson())),
        http.get(`${API}/repos/acme/arch/git/ref/heads/main`, ({ request }) => {
          auth.push(request.headers.get('authorization') ?? '');
          calls.push('GET ref main');
          return HttpResponse.json({ object: { sha: 'base' } });
        }),
        http.post(`${API}/repos/acme/arch/git/refs`, async ({ request }) => {
          calls.push(`POST refs ${JSON.stringify(await request.json())}`);
          return HttpResponse.json({}, { status: 201 });
        }),
        http.get(`${API}/repos/acme/arch/contents/docs/adr/0007.md`, () =>
          HttpResponse.json({ message: 'Not Found' }, { status: 404 }),
        ),
        http.get(`${API}/repos/acme/arch/contents/docs/adr/0006.md`, () =>
          HttpResponse.json({ sha: 'oldsha' }),
        ),
        http.put(
          `${API}/repos/acme/arch/contents/:a/:b/:c`,
          async ({ request, params }) => {
            const b = (await request.json()) as Record<string, string>;
            calls.push(
              `PUT ${params.c} branch=${b.branch} sha=${
                b.sha ?? '-'
              } msg=${JSON.stringify(b.message)} body=${Buffer.from(
                b.content,
                'base64',
              ).toString()}`,
            );
            return HttpResponse.json({}, { status: 201 });
          },
        ),
        http.post(`${API}/repos/acme/arch/pulls`, async ({ request }) => {
          calls.push(`POST pulls ${JSON.stringify(await request.json())}`);
          return HttpResponse.json(
            { html_url: 'https://github.com/acme/arch/pull/12', number: 12 },
            { status: 201 },
          );
        }),
        http.post(
          `${API}/repos/acme/arch/pulls/12/requested_reviewers`,
          async ({ request }) => {
            calls.push(
              `POST reviewers ${JSON.stringify(await request.json())}`,
            );
            return HttpResponse.json({}, { status: 201 });
          },
        ),
      );
      const out = await make().openPullRequest(req);
      expect(out).toEqual({
        url: 'https://github.com/acme/arch/pull/12',
        number: 12,
        branch: 'adr/0007-use-kafka',
      });
      expect(auth).toEqual(['token ghu_user_token_987654']);
      expect(calls[0]).toBe('GET ref main');
      expect(calls[1]).toBe(
        'POST refs {"ref":"refs/heads/adr/0007-use-kafka","sha":"base"}',
      );
      const puts = calls.filter(c => c.startsWith('PUT'));
      expect(puts).toHaveLength(2);
      for (const c of puts) {
        expect(c).toContain('branch=adr/0007-use-kafka');
        expect(c).toContain('Co-authored-by: Ann <ann@example.com>');
      }
      expect(puts.find(c => c.startsWith('PUT 0006'))).toContain('sha=oldsha');
      expect(puts.find(c => c.startsWith('PUT 0007'))).toContain('sha=-');
      expect(
        calls.some(c => /branch=main/.test(c) || c.includes('refs/heads/main')),
      ).toBe(false);
      expect(calls).toContain(
        'POST pulls {"title":"ADR 7","body":"Please review","head":"adr/0007-use-kafka","base":"main"}',
      );
      expect(calls).toContain(
        'POST reviewers {"reviewers":["ann"],"team_reviewers":["core"]}',
      );
    });

    it('opens against an explicit base branch and skips reviewers and co-author when none are given', async () => {
      const bodies: unknown[] = [];
      server.use(
        http.get(`${API}/repos/acme/arch/git/ref/heads/develop`, () =>
          HttpResponse.json({ object: { sha: 'dev' } }),
        ),
        http.post(`${API}/repos/acme/arch/git/refs`, () =>
          HttpResponse.json({}, { status: 201 }),
        ),
        http.get(`${API}/repos/acme/arch/contents/docs/adr/0007.md`, () =>
          HttpResponse.json({ message: 'Not Found' }, { status: 404 }),
        ),
        http.put(
          `${API}/repos/acme/arch/contents/:a/:b/:c`,
          async ({ request }) => {
            bodies.push(await request.json());
            return HttpResponse.json({}, { status: 201 });
          },
        ),
        http.post(`${API}/repos/acme/arch/pulls`, async ({ request }) => {
          bodies.push(await request.json());
          return HttpResponse.json(
            { html_url: 'https://github.com/acme/arch/pull/3', number: 3 },
            { status: 201 },
          );
        }),
      );
      const { reviewers: _r, coAuthor: _c, ...bare } = req;
      await make().openPullRequest({
        ...bare,
        files: [req.files[0]],
        baseBranch: 'develop',
      });
      expect(bodies[0]).toMatchObject({ message: 'Add ADR 7' });
      expect(bodies[1]).toMatchObject({ base: 'develop' });
    });

    it('SCM-ALL-2 refuses without an author identity, before any request is made', async () => {
      await expect(
        make().openPullRequest({ ...req, onBehalfOfToken: undefined }),
      ).rejects.toBeInstanceOf(NotAllowedError);
    });

    it('T-SCM-ALL-4 a failure that echoes a token is redacted, whichever token it is', async () => {
      server.use(
        http.get(`${API}/repos/acme/arch/git/ref/heads/main`, () =>
          HttpResponse.json(
            { message: `Bad credentials ghu_user_token_987654 and ${TOKEN}` },
            { status: 401 },
          ),
        ),
        http.get(`${API}/repos/acme/arch`, () => HttpResponse.json(repoJson())),
      );
      const err = await make()
        .openPullRequest(req)
        .catch(e => e);
      expect(String(err.message)).not.toContain('ghu_user_token_987654');
      expect(String(err.message)).not.toContain(TOKEN);
      expect(err.message).toContain('***');
      expect(JSON.stringify(err)).not.toContain('token');
    });

    it('SCM-ALL-8 talks to a GitHub Enterprise Server host through its apiBaseUrl', async () => {
      server.use(
        http.get('https://ghe.example.com/api/v3/repos/acme/arch', () =>
          HttpResponse.json(repoJson()),
        ),
      );
      const p = make([
        {
          host: 'ghe.example.com',
          apiBaseUrl: 'https://ghe.example.com/api/v3',
          token: TOKEN,
        },
      ]);
      await expect(
        p.getRepoMetadata({ ...repo, host: 'ghe.example.com' }),
      ).resolves.toMatchObject({ archived: false });
    });

    it('turns a 404 on a repository into NotFoundError', async () => {
      server.use(
        http.get(`${API}/repos/acme/arch`, () =>
          HttpResponse.json({ message: 'Not Found' }, { status: 404 }),
        ),
      );
      await expect(make().getRepoMetadata(repo)).rejects.toBeInstanceOf(
        NotFoundError,
      );
    });
  });

  describe('webhooks', () => {
    const body = Buffer.from(JSON.stringify({ zen: 'x' }));
    const sig = (secret: string, b = body) =>
      `sha256=${createHmac('sha256', secret).update(b).digest('hex')}`;
    const p = make();

    it('T-SCM-GH-3 accepts a valid signature, or the second secret during rotation', () => {
      const headers = {
        'X-Hub-Signature-256': sig('new-secret'),
        'X-GitHub-Delivery': 'd-1',
      };
      expect(
        p.verifyWebhook({ headers, rawBody: body }, [
          'old-secret',
          'new-secret',
        ]),
      ).toEqual({ ok: true, deliveryId: 'd-1' });
    });

    it('T-SCM-GH-3 rejects an invalid, short, missing or oversize signature', () => {
      const d = { 'x-github-delivery': 'd' };
      expect(
        p.verifyWebhook(
          {
            headers: { ...d, 'x-hub-signature-256': sig('wrong') },
            rawBody: body,
          },
          ['s'],
        ),
      ).toEqual({ ok: false, reason: 'bad-signature' });
      expect(
        p.verifyWebhook(
          {
            headers: { ...d, 'x-hub-signature-256': 'sha256=abc' },
            rawBody: body,
          },
          ['s'],
        ),
      ).toEqual({ ok: false, reason: 'bad-signature' });
      expect(
        p.verifyWebhook(
          { headers: { ...d, 'x-hub-signature-256': sig('s') }, rawBody: body },
          [],
        ),
      ).toEqual({ ok: false, reason: 'bad-signature' });
      expect(p.verifyWebhook({ headers: d, rawBody: body }, ['s'])).toEqual({
        ok: false,
        reason: 'missing-signature',
      });
      expect(
        p.verifyWebhook(
          {
            headers: { ...d, 'x-hub-signature-256': sig('s') },
            rawBody: Buffer.alloc(1_048_577),
          },
          ['s'],
        ),
      ).toEqual({ ok: false, reason: 'too-large' });
    });

    it('T-SCM-GH-3 refuses a signed delivery that has no delivery id', () => {
      expect(
        p.verifyWebhook(
          { headers: { 'x-hub-signature-256': sig('s') }, rawBody: body },
          ['s'],
        ),
      ).toEqual({ ok: false, reason: 'unsupported' });
    });

    it('SCM-GH-1 collects webhook secrets from the integration, apps and top level', () => {
      const i = integrations([
        {
          host: 'github.com',
          apps: [
            {
              appId: 1,
              privateKey: 'k',
              clientId: 'c',
              clientSecret: 's',
              webhookSecret: 'w1',
            },
            { appId: 2, privateKey: 'k', clientId: 'c', clientSecret: 's' },
          ],
        },
      ]);
      expect(githubWebhookSecrets(i, 'github.com')).toEqual(['w1']);
      expect(githubWebhookSecrets(i, 'other.example.com')).toEqual([]);
      expect(
        githubWebhookSecrets(
          integrations([{ host: 'github.com', token: TOKEN }]),
          'github.com',
        ),
      ).toEqual([]);
    });
  });

  describe('toRepoEvent', () => {
    const p = make();
    const repository = {
      name: 'arch',
      owner: { login: 'acme' },
      html_url: 'https://github.com/acme/arch',
    };
    const ev = (name: string) => ({ 'x-github-event': name });
    const ref = {
      scm: 'github',
      host: 'github.com',
      owner: 'acme',
      name: 'arch',
    };

    it('T-SCM-GH-4 maps push with the changed paths of every commit', () => {
      const payload = {
        repository,
        commits: [
          { added: ['a.md'], modified: ['b.md', 'a.md'], removed: ['c.md'] },
          { added: [], modified: ['d.md'], removed: [] },
        ],
      };
      expect(p.toRepoEvent(payload, ev('push'))).toEqual({
        type: 'push',
        repo: ref,
        changedPaths: ['a.md', 'b.md', 'c.md', 'd.md'],
      });
    });

    it('T-SCM-GH-4 maps pull request, review and review comment events to a pull request number', () => {
      const pr = { repository, pull_request: { number: 4 } };
      expect(p.toRepoEvent(pr, ev('pull_request'))).toEqual({
        type: 'pull_request',
        repo: ref,
        prNumber: 4,
      });
      expect(p.toRepoEvent(pr, ev('pull_request_review'))).toEqual({
        type: 'review',
        repo: ref,
        prNumber: 4,
      });
      expect(p.toRepoEvent(pr, ev('pull_request_review_comment'))).toEqual({
        type: 'comment',
        repo: ref,
        prNumber: 4,
      });
    });

    it('T-SCM-GH-4 maps a comment on a pull request, but not a comment on an issue', () => {
      expect(
        p.toRepoEvent(
          { repository, issue: { number: 8, pull_request: {} } },
          ev('issue_comment'),
        ),
      ).toEqual({ type: 'comment', repo: ref, prNumber: 8 });
      expect(
        p.toRepoEvent(
          { repository, issue: { number: 8 } },
          ev('issue_comment'),
        ),
      ).toBeUndefined();
    });

    it('T-SCM-GH-4 ignores other events, malformed payloads and a missing event header', () => {
      expect(p.toRepoEvent({ repository }, ev('star'))).toBeUndefined();
      expect(p.toRepoEvent({ repository }, {})).toBeUndefined();
      expect(p.toRepoEvent('nope', ev('push'))).toBeUndefined();
      expect(
        p.toRepoEvent({ repository: { name: 'x' } }, ev('push')),
      ).toBeUndefined();
      expect(p.toRepoEvent({ repository }, ev('pull_request'))).toBeUndefined();
    });

    it('reads the host from the repository URL, including a GitHub Enterprise Server host', () => {
      const r = {
        ...repository,
        html_url: 'https://ghe.example.com/acme/arch',
      };
      expect(
        p.toRepoEvent({ repository: r, commits: [] }, ev('push')),
      ).toMatchObject({ repo: { host: 'ghe.example.com' } });
    });
  });
});

describe('GithubScmProvider errors, GitHub Apps and review states', () => {
  const APP = {
    host: 'github.com',
    apps: [
      {
        appId: 1,
        privateKey: 'private-key-material-123',
        clientId: 'client-id',
        clientSecret: 'client-secret-456',
        webhookSecret: 'hook-secret-789',
      },
    ],
  };
  const appProvider = () =>
    new GithubScmProvider({
      integrations: integrations([APP]),
      salt: SALT,
      gateFor: () => fastGate(),
      credentials: {
        getCredentials: async () => ({
          type: 'app',
          token: 'ghs_installation_token_1',
        }),
      },
    });

  it('T-SCM-GH-8 reads with an installation token from the credentials provider, as a GitHub App does', async () => {
    server.use(
      http.get(`${API}/repos/acme/arch`, ({ request }) => {
        expect(request.headers.get('authorization')).toBe(
          'token ghs_installation_token_1',
        );
        return HttpResponse.json(repoJson());
      }),
    );
    await expect(appProvider().getRepoMetadata(repo)).resolves.toMatchObject({
      archived: false,
    });
  });

  it('T-SCM-ALL-4 redacts every secret of a GitHub App from an error', async () => {
    server.use(
      http.get(`${API}/repos/acme/arch`, () =>
        HttpResponse.json(
          {
            message:
              'nope private-key-material-123 client-secret-456 hook-secret-789 ghs_installation_token_1',
          },
          { status: 500 },
        ),
      ),
    );
    const err = await appProvider()
      .getRepoMetadata(repo)
      .catch(e => e);
    for (const s of [
      'private-key-material-123',
      'client-secret-456',
      'hook-secret-789',
    ]) {
      expect(err.message).not.toContain(s);
    }
  });

  it('T-SCM-ALL-4 redacts the integration token from a credentials failure', async () => {
    const p = new GithubScmProvider({
      integrations: integrations(),
      salt: SALT,
      credentials: {
        getCredentials: async () => {
          throw new Error(`cannot sign ${TOKEN}`);
        },
      },
    });
    const err = await p.getRepoMetadata(repo).catch(e => e);
    expect(err.message).toBe('cannot sign ***');
  });

  it('maps 401 and 403 to NotAllowedError, 404 to NotFoundError and anything else to a plain error', async () => {
    const status = (code: number) =>
      server.use(
        http.get(`${API}/repos/acme/arch`, () =>
          HttpResponse.json({ message: 'm' }, { status: code }),
        ),
      );
    status(401);
    await expect(make().getRepoMetadata(repo)).rejects.toBeInstanceOf(
      NotAllowedError,
    );
    status(403);
    await expect(make().getRepoMetadata(repo)).rejects.toBeInstanceOf(
      NotAllowedError,
    );
    status(422);
    const err = await make()
      .getRepoMetadata(repo)
      .catch(e => e);
    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(NotAllowedError);
    expect(err).not.toBeInstanceOf(NotFoundError);
  });

  it('passes on a failure other than 404 when listing teams', async () => {
    server.use(
      http.get(`${API}/repos/acme/arch/teams`, () =>
        HttpResponse.json({ message: 'bad' }, { status: 422 }),
      ),
      http.get(`${API}/repos/acme/arch/collaborators`, () =>
        HttpResponse.json([]),
      ),
    );
    await expect(make().listReadPrincipals(repo)).rejects.toThrow('bad');
  });

  it('refuses to overwrite a folder with a file', async () => {
    server.use(
      http.get(`${API}/repos/acme/arch/git/ref/heads/main`, () =>
        HttpResponse.json({ object: { sha: 'base' } }),
      ),
      http.post(`${API}/repos/acme/arch/git/refs`, () =>
        HttpResponse.json({}, { status: 201 }),
      ),
      http.get(`${API}/repos/acme/arch/contents/docs/adr`, () =>
        HttpResponse.json([{ name: 'x' }]),
      ),
    );
    await expect(
      make().openPullRequest({
        repo,
        branchName: 'adr/x',
        title: 't',
        body: 'b',
        commitMessage: 'm',
        files: [{ path: 'docs/adr', content: 'x' }],
        onBehalfOfToken: 'ghu_user_token_987654',
      }),
    ).rejects.toBeInstanceOf(InputError);
  });

  it('counts an approval, a change request that replaces it, a dismissal and a plain comment', async () => {
    const pr = {
      number: 1,
      html_url: 'u',
      title: 't',
      state: 'open',
      merged_at: null,
      closed_at: null,
      created_at: '2026-11-01T00:00:00Z',
      updated_at: '2026-11-02T00:00:00Z',
      user: { login: 'ann' },
    };
    const reviews = [
      {
        user: { login: 'bob' },
        state: 'APPROVED',
        submitted_at: '2026-11-02T00:00:00Z',
      },
      {
        user: { login: 'bob' },
        state: 'CHANGES_REQUESTED',
        submitted_at: '2026-11-03T00:00:00Z',
      },
      {
        user: { login: 'cy' },
        state: 'DISMISSED',
        submitted_at: '2026-11-04T00:00:00Z',
      },
      {
        user: { login: 'di' },
        state: 'COMMENTED',
        submitted_at: '2026-11-05T00:00:00Z',
      },
      {
        user: { login: 'di' },
        state: 'COMMENTED',
        submitted_at: '2026-11-06T00:00:00Z',
      },
      { user: { login: 'ed' }, state: 'APPROVED', submitted_at: null },
    ];
    server.use(
      http.get(`${API}/repos/acme/arch/commits`, () => HttpResponse.json([])),
      http.get(`${API}/repos/acme/arch/pulls`, () => HttpResponse.json([pr])),
      http.get(`${API}/repos/acme/arch/pulls/1/files`, () =>
        HttpResponse.json([{ filename: 'docs/adr/1.md' }]),
      ),
      http.get(`${API}/repos/acme/arch/pulls/1`, () =>
        HttpResponse.json({ ...pr, comments: 0, review_comments: 0 }),
      ),
      http.get(`${API}/repos/acme/arch/pulls/1/reviews`, () =>
        HttpResponse.json(reviews),
      ),
      http.post(`${API}/graphql`, () =>
        HttpResponse.json({
          data: {
            repository: {
              pullRequest: { reviewThreads: { totalCount: 0, nodes: [] } },
            },
          },
        }),
      ),
      http.get(`${API}/repos/acme/arch/branches`, () => HttpResponse.json([])),
    );
    const a = await make().getActivity(repo, ['docs/adr'], undefined);
    const h = (l: string) => identityHash(SALT, 'github', l);
    expect(a.pullRequests[0].reviewers).toEqual([
      { hash: h('bob'), approved: false },
      { hash: h('cy'), approved: false },
      { hash: h('di'), approved: false },
      { hash: h('ed'), approved: true },
    ]);
    expect(a.pullRequests[0].approvals).toBe(1);
    expect(a.pullRequests[0].firstReviewAt).toBe('2026-11-02T00:00:00Z');
  });

  it('a closed, unmerged pull request is closed', async () => {
    const pr = {
      number: 2,
      html_url: 'u',
      title: 't',
      state: 'closed',
      merged_at: null,
      closed_at: '2026-11-03T00:00:00Z',
      created_at: '2026-11-01T00:00:00Z',
      updated_at: '2026-11-03T00:00:00Z',
      user: { login: 'ann' },
    };
    server.use(
      http.get(`${API}/repos/acme/arch/commits`, () => HttpResponse.json([])),
      http.get(`${API}/repos/acme/arch/pulls`, () => HttpResponse.json([pr])),
      http.get(`${API}/repos/acme/arch/pulls/2/files`, () =>
        HttpResponse.json([{ filename: 'docs/adr/2.md' }]),
      ),
      http.get(`${API}/repos/acme/arch/pulls/2`, () => HttpResponse.json(pr)),
      http.get(`${API}/repos/acme/arch/pulls/2/reviews`, () =>
        HttpResponse.json([]),
      ),
      http.post(`${API}/graphql`, () =>
        HttpResponse.json({
          data: {
            repository: {
              pullRequest: { reviewThreads: { totalCount: 0, nodes: [] } },
            },
          },
        }),
      ),
      http.get(`${API}/repos/acme/arch/branches`, () => HttpResponse.json([])),
    );
    const a = await make()
      .getActivity(
        { ...repo, defaultBranch: undefined },
        ['docs/adr'],
        undefined,
      )
      .catch(e => e);
    // the default branch is looked up when the reference does not carry it
    expect(a).toBeInstanceOf(Error);
    server.use(
      http.get(`${API}/repos/acme/arch`, () => HttpResponse.json(repoJson())),
    );
    const b = await make().getActivity(
      { ...repo, defaultBranch: undefined },
      ['docs/adr'],
      undefined,
    );
    expect(b.pullRequests[0].state).toBe('closed');
  });
});

describe('HostGate with the real clock', () => {
  it('waits on real timers by default', async () => {
    jest.useFakeTimers();
    try {
      const gate = new HostGate();
      const err = Object.assign(new Error('slow down'), {
        status: 429,
        response: { headers: { 'retry-after': '1' } },
      });
      const fn = jest
        .fn()
        .mockRejectedValueOnce(err)
        .mockResolvedValueOnce('ok');
      const done = gate.run(fn);
      await jest.advanceTimersByTimeAsync(1000);
      await expect(done).resolves.toBe('ok');
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('GithubScmProvider remaining branches', () => {
  it('uses a real HostGate when none is injected', async () => {
    server.use(
      http.get(`${API}/repos/acme/arch`, () => HttpResponse.json(repoJson())),
    );
    const p = new GithubScmProvider({
      integrations: integrations(),
      salt: SALT,
    });
    await expect(p.getRepoMetadata(repo)).resolves.toMatchObject({
      archived: false,
    });
    await expect(p.getRepoMetadata(repo)).resolves.toMatchObject({
      archived: false,
    });
  });

  it('ignores a branch whose comparison lists no files or no commit date', async () => {
    server.use(
      http.get(`${API}/repos/acme/arch/commits`, () => HttpResponse.json([])),
      http.get(`${API}/repos/acme/arch/pulls`, () => HttpResponse.json([])),
      http.get(`${API}/repos/acme/arch/branches`, () =>
        HttpResponse.json([{ name: 'nofiles' }, { name: 'nodate' }]),
      ),
      http.get(`${API}/repos/acme/arch/compare/main...nofiles`, () =>
        HttpResponse.json({
          ahead_by: 1,
          commits: [
            { commit: { committer: { date: '2026-08-01T00:00:00Z' } } },
          ],
        }),
      ),
      http.get(`${API}/repos/acme/arch/compare/main...nodate`, () =>
        HttpResponse.json({
          ahead_by: 1,
          files: [{ filename: 'docs/adr/9.md' }],
          commits: [{ commit: { committer: null } }],
        }),
      ),
    );
    const p = new GithubScmProvider({
      integrations: integrations(),
      salt: SALT,
      gateFor: () => fastGate(),
    });
    const a = await p.getActivity(repo, ['docs/adr'], undefined);
    expect(a.branches).toEqual([
      {
        name: 'nodate',
        paths: ['docs/adr/9.md'],
        lastCommitDate: '1970-01-01T00:00:00.000Z',
        aheadBy: 1,
      },
    ]);
  });
});

describe('GithubScmProvider with a dedicated authoring App (SCM-GH-2a)', () => {
  const pem = generateKeyPairSync('rsa', { modulusLength: 2048 })
    .privateKey.export({ type: 'pkcs1', format: 'pem' })
    .toString();
  const withApp = () =>
    new GithubScmProvider({
      integrations: integrations(),
      salt: SALT,
      gateFor: () => fastGate(),
      authoring: new GithubAppAuthor({
        appId: '77',
        signer: privateKeySigner(pem),
      }),
    });
  const req = {
    repo,
    branchName: 'adr/0008-use-vault',
    title: 'ADR 8',
    body: 'Please review',
    commitMessage: 'Add ADR 8',
    files: [{ path: 'docs/adr/0008.md', content: '# 8' }],
  };
  const prFlow = (seen: string[]) => [
    http.get(`${API}/repos/acme/arch`, () => HttpResponse.json(repoJson())),
    http.get(`${API}/repos/acme/arch/git/ref/heads/main`, ({ request }) => {
      seen.push(`ref ${request.headers.get('authorization')}`);
      return HttpResponse.json({ object: { sha: 'base' } });
    }),
    http.post(`${API}/repos/acme/arch/git/refs`, () =>
      HttpResponse.json({}, { status: 201 }),
    ),
    http.get(`${API}/repos/acme/arch/contents/docs/adr/0008.md`, () =>
      HttpResponse.json({ message: 'Not Found' }, { status: 404 }),
    ),
    http.put(`${API}/repos/acme/arch/contents/:a/:b/:c`, ({ request }) => {
      seen.push(`put ${request.headers.get('authorization')}`);
      return HttpResponse.json({}, { status: 201 });
    }),
    http.post(`${API}/repos/acme/arch/pulls`, () =>
      HttpResponse.json(
        { html_url: 'https://github.com/acme/arch/pull/8', number: 8 },
        { status: 201 },
      ),
    ),
  ];

  const installed = (permissions: object | number) => [
    http.get(`${API}/repos/acme/arch/installation`, () =>
      HttpResponse.json({ id: 9 }),
    ),
    http.post(`${API}/app/installations/9/access_tokens`, () =>
      typeof permissions === 'number'
        ? HttpResponse.json(
            { message: 'Unprocessable' },
            { status: permissions },
          )
        : HttpResponse.json(
            {
              token: 'ghs_author_installation_token',
              expires_at: new Date(Date.now() + 3_600_000).toISOString(),
              permissions,
            },
            { status: 201 },
          ),
    ),
  ];
  const bare = () =>
    new GithubScmProvider({
      integrations: integrations(),
      salt: SALT,
      gateFor: () => fastGate(),
    });

  it('T-SCM-GH-15 has no identity to open pull requests with when there is no App and no user token', async () => {
    await expect(bare().canOpenPullRequests(repo)).resolves.toEqual({
      allowed: false,
      reason: 'no-identity',
    });
  });

  it("T-SCM-GH-15 follows the user's own permission on the repository, read with the user's token", async () => {
    const seen: string[] = [];
    for (const [push, want] of [
      [true, { allowed: true }],
      [false, { allowed: false, reason: 'read-only' }],
    ] as const) {
      server.use(
        http.get(`${API}/repos/acme/arch`, ({ request }) => {
          seen.push(String(request.headers.get('authorization')));
          return HttpResponse.json({ ...repoJson(), permissions: { push } });
        }),
      );
      await expect(
        bare().canOpenPullRequests(repo, 'ghu_user_token_987654'),
      ).resolves.toEqual(want);
    }
    expect(seen).toEqual([
      'token ghu_user_token_987654',
      'token ghu_user_token_987654',
    ]);
  });

  it('T-SCM-GH-15 treats a user token that does not say what it can do as read-only', async () => {
    server.use(
      http.get(`${API}/repos/acme/arch`, () => HttpResponse.json(repoJson())),
    );
    await expect(
      bare().canOpenPullRequests(repo, 'ghu_user_token_987654'),
    ).resolves.toEqual({ allowed: false, reason: 'read-only' });
  });

  it('T-SCM-GH-15 allows an App that is installed with write access, and refuses one that cannot write to the repository', async () => {
    server.use(...installed({ contents: 'write', pull_requests: 'write' }));
    await expect(withApp().canOpenPullRequests(repo)).resolves.toEqual({
      allowed: true,
    });
    for (const status of [404, 422]) {
      server.use(
        http.get(`${API}/repos/acme/arch/installation`, () =>
          status === 404
            ? HttpResponse.json({ message: 'Not Found' }, { status })
            : HttpResponse.json({ id: 9 }),
        ),
        ...(status === 422 ? installed(422) : []),
      );
      await expect(withApp().canOpenPullRequests(repo)).resolves.toEqual({
        allowed: false,
        reason: 'read-only',
      });
    }
  });

  it("T-SCM-GH-15 prefers the user's token over the App when both exist", async () => {
    server.use(
      http.get(`${API}/repos/acme/arch`, () =>
        HttpResponse.json({ ...repoJson(), permissions: { push: true } }),
      ),
    );
    await expect(
      withApp().canOpenPullRequests(repo, 'ghu_user_token_987654'),
    ).resolves.toEqual({ allowed: true });
  });

  it('T-SCM-GH-11 opens the pull request as the authoring App, with a token for that repository, and never with the reader credentials', async () => {
    const seen: string[] = [];
    server.use(
      http.get(`${API}/repos/acme/arch/installation`, ({ request }) => {
        seen.push(
          `installation ${request.headers.get('authorization')?.split(' ')[0]}`,
        );
        return HttpResponse.json({ id: 9 });
      }),
      http.post(
        `${API}/app/installations/9/access_tokens`,
        async ({ request }) => {
          seen.push(`token-request ${JSON.stringify(await request.json())}`);
          return HttpResponse.json(
            {
              token: 'ghs_author_installation_token',
              expires_at: new Date(Date.now() + 3_600_000).toISOString(),
            },
            { status: 201 },
          );
        },
      ),
      ...prFlow(seen),
    );
    const out = await withApp().openPullRequest(req);
    expect(out.number).toBe(8);
    expect(seen).toEqual([
      'installation bearer',
      'token-request {"repositories":["arch"],"permissions":{"contents":"write","pull_requests":"write"}}',
      'ref token ghs_author_installation_token',
      'put token ghs_author_installation_token',
    ]);
    expect(seen.join()).not.toContain(TOKEN);
  });

  it("T-SCM-GH-11 the requesting user's own token wins, and then the App is not asked for anything", async () => {
    const seen: string[] = [];
    server.use(...prFlow(seen));
    await withApp().openPullRequest({
      ...req,
      onBehalfOfToken: 'ghu_user_token_987654',
    });
    expect(seen).toEqual([
      'ref token ghu_user_token_987654',
      'put token ghu_user_token_987654',
    ]);
  });

  it('T-SCM-GH-11 an App that is not installed on the repository is reported as not found, without any credential in the message', async () => {
    server.use(
      http.get(`${API}/repos/acme/arch/installation`, () =>
        HttpResponse.json({ message: 'Not Found' }, { status: 404 }),
      ),
    );
    const err = await withApp()
      .openPullRequest(req)
      .catch(e => e);
    expect(err).toBeInstanceOf(NotFoundError);
    expect(JSON.stringify(err)).not.toMatch(/eyJ/);
  });
});
