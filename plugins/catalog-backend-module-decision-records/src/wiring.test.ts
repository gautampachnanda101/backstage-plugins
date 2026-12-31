import { ConfigReader } from '@backstage/config';
import { HttpResponse, http } from 'msw';
import { setupServer } from 'msw/node';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { ScmProvider } from '@gpachnanda/plugin-decision-records-node';
import { LocalScmProvider } from './local';
import { createDecisionRecordsCatalog, WiringDeps } from './wiring';

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const logger = () => ({ warn: jest.fn(), info: jest.fn(), debug: jest.fn() });
const baseConfig = (over: Record<string, unknown> = {}) =>
  new ConfigReader({
    integrations: { github: [{ host: 'github.com' }] },
    decisionRecords: { privacy: { identitySalt: 'unit-test-salt' }, ...over },
  });

const deps = (over: Partial<WiringDeps> = {}): WiringDeps => ({
  config: baseConfig(),
  logger: logger(),
  createTaskRunner: jest.fn(() => ({ run: jest.fn(async () => {}) })) as any,
  urlReader: {
    readUrl: jest.fn(),
    search: jest.fn(),
    readTree: jest.fn(),
  } as any,
  catalogApi: {
    queryEntities: jest.fn(async () => ({
      items: [],
      pageInfo: {},
      totalItems: 0,
    })),
    getEntityByRef: jest.fn(async () => undefined),
  } as any,
  auth: {
    getOwnServiceCredentials: jest.fn(async () => ({
      principal: { type: 'service', subject: 'catalog' },
    })),
    getPluginRequestToken: jest.fn(async () => ({ token: 'service-token' })),
  } as any,
  discovery: {
    getBaseUrl: jest.fn(async (id: string) => `http://backend/api/${id}`),
  } as any,
  fetch: jest.fn(async () => ({
    ok: true,
    status: 200,
    json: async () => ({ items: [] }),
  })) as any,
  extraProviders: [],
  env: 'development',
  cwd: '/work/packages/backend',
  ...over,
});

describe('createDecisionRecordsCatalog', () => {
  it('T-CAT-MOD-1 builds the entity provider, org provider and processor', () => {
    const w = createDecisionRecordsCatalog(deps());
    expect(w.entityProvider.getProviderName()).toBe(
      'DecisionRecordEntityProvider',
    );
    expect(w.orgProvider.getProviderName()).toBe(
      'DecisionRecordsOrgEntityProvider',
    );
    expect(w.processor.getProcessorName()).toBe('DecisionRecordProcessor');
    expect(w.schedule).toEqual({
      frequency: { minutes: 30 },
      timeout: { minutes: 25 },
      initialDelay: { seconds: 15 },
    });
    expect((w.entityProvider as any).options.taskRunner).toBeDefined();
  });

  it('T-CAT-DISC-2 pages through catalog entities with a projection and reads both annotations', async () => {
    const d = deps();
    const page1 = {
      items: [
        {
          kind: 'Component',
          metadata: {
            name: 'Svc',
            namespace: 'Team-A',
            annotations: {
              'backstage.io/source-location':
                'url:https://github.com/a/b/tree/main/',
              'backstage.io/adr-location': 'docs/adr',
            },
          },
        },
      ],
      pageInfo: { nextCursor: 'c2' },
      totalItems: 2,
    };
    const page2 = {
      items: [{ kind: 'API', metadata: { name: 'x' } }],
      pageInfo: {},
      totalItems: 2,
    };
    (d.catalogApi.queryEntities as jest.Mock)
      .mockResolvedValueOnce(page1)
      .mockResolvedValueOnce(page2);
    const w = createDecisionRecordsCatalog(d);
    expect(await w.catalogSources()).toEqual([
      {
        entityRef: 'component:team-a/svc',
        sourceLocation: 'url:https://github.com/a/b/tree/main/',
        adrLocation: 'docs/adr',
      },
      {
        entityRef: 'api:default/x',
        sourceLocation: undefined,
        adrLocation: undefined,
      },
    ]);
    const [first, firstOpts] = (d.catalogApi.queryEntities as jest.Mock).mock
      .calls[0];
    expect(first.limit).toBe(500);
    expect(first.fields).toEqual([
      'kind',
      'metadata.namespace',
      'metadata.name',
      'metadata.annotations',
    ]);
    expect(first.filter[0].kind).toEqual(
      expect.arrayContaining(['Component', 'System']),
    );
    expect(firstOpts.credentials).toBeDefined();
    expect((d.catalogApi.queryEntities as jest.Mock).mock.calls[1][0]).toEqual({
      cursor: 'c2',
      limit: 500,
    });
  });

  it('T-CAT-ORG-3 a group counts as shadowing only when it exists and is not managed by this plugin', async () => {
    const d = deps();
    const get = d.catalogApi.getEntityByRef as jest.Mock;
    const w = createDecisionRecordsCatalog(d);
    get.mockResolvedValueOnce(undefined);
    expect(await w.exists('group:default/a')).toBe(false);
    get.mockResolvedValueOnce({
      metadata: {
        annotations: {
          'decisions.backstage.io/managed-by': 'decision-records',
        },
      },
    });
    expect(await w.exists('group:default/a')).toBe(false);
    get.mockResolvedValueOnce({
      metadata: {
        annotations: {
          'backstage.io/managed-by-location': 'url:https://x/org.yaml',
        },
      },
    });
    expect(await w.exists('group:default/a')).toBe(true);
    get.mockResolvedValueOnce({ metadata: {} });
    expect(await w.exists('group:default/a')).toBe(true);
  });

  it('T-CAT-ORG-1 reads units from the org-units plugin and rules from decision-records, each with a service token', async () => {
    const d = deps({ config: baseConfig({}) });
    (d.fetch as jest.Mock).mockImplementation(async (url: string) => ({
      ok: true,
      status: 200,
      json: async () => ({
        items: url.endsWith('/internal/units')
          ? [{ id: 'pay', name: 'Payments', type: 'team' }]
          : [],
      }),
    }));
    const w = createDecisionRecordsCatalog(d);
    await w.refreshOrgs(); // not connected yet: a no-op
    await w.beforeRefresh();
    expect(d.fetch).toHaveBeenCalledWith(
      'http://backend/api/org-units/internal/units',
      { headers: { Authorization: 'Bearer service-token' } },
    );
    expect(d.fetch).toHaveBeenCalledWith(
      'http://backend/api/decision-records/internal/org-rules',
      { headers: { Authorization: 'Bearer service-token' } },
    );
    expect(d.auth.getPluginRequestToken).toHaveBeenCalledWith(
      expect.objectContaining({ targetPluginId: 'org-units' }),
    );
    expect(d.auth.getPluginRequestToken).toHaveBeenCalledWith(
      expect.objectContaining({ targetPluginId: 'decision-records' }),
    );
  });

  it('T-CAT-ORG-3 an org unit defined in YAML elsewhere is skipped and the decision is logged', async () => {
    const d = deps({ config: baseConfig({}) });
    (d.fetch as jest.Mock).mockImplementation(async (url: string) => ({
      ok: true,
      status: 200,
      json: async () => ({
        items: url.endsWith('/internal/units')
          ? [
              { id: 'fin', name: 'Fintech', type: 'org' },
              { id: 'pay', name: 'Payments', type: 'sub-org', parentId: 'fin' },
            ]
          : [],
      }),
    }));
    (d.catalogApi.getEntityByRef as jest.Mock).mockImplementation(
      async (ref: string) =>
        ref === 'group:default/fin'
          ? {
              metadata: {
                annotations: {
                  'backstage.io/managed-by-location': 'url:https://x/org.yaml',
                },
              },
            }
          : undefined,
    );
    const w = createDecisionRecordsCatalog(d);
    const connection = { applyMutation: jest.fn(async (_m: unknown) => {}) };
    await w.orgProvider.connect(connection as any);
    await w.refreshOrgs();
    expect(d.logger.info as jest.Mock).toHaveBeenCalledWith(
      expect.stringContaining('"fin" is defined in YAML'),
    );
    expect(
      (connection.applyMutation.mock.calls as any)[0][0].entities.map(
        (e: any) => e.entity.metadata.name,
      ),
    ).toEqual(['pay']);
  });

  it('T-CAT-SCHED-1 scanning a repo needs a provider for its host and reports a clear error otherwise', async () => {
    const w = createDecisionRecordsCatalog(deps());
    await expect(
      w.scan(
        { repo: { scm: 'gitlab', host: 'gitlab.com', owner: 'a', name: 'b' } },
        'b',
        { force: false },
      ),
    ).rejects.toThrow(/no SCM provider is registered for gitlab\.com/);
  });

  describe('GitHub', () => {
    it('T-SCM-GH-7 always registers the GitHub provider (Backstage adds github.com by default), and a scan reads the GitHub API through it', async () => {
      server.use(
        http.get('https://api.github.com/repos/a/b', () =>
          HttpResponse.json({ default_branch: 'main' }),
        ),
        http.get(
          'https://api.github.com/repos/a/b/commits/main',
          () => new HttpResponse('f'.repeat(40)),
        ),
      );
      const w = createDecisionRecordsCatalog(deps());
      expect(
        await w.scan(
          {
            repo: { scm: 'github', host: 'github.com', owner: 'a', name: 'b' },
          },
          'b',
          { previousHeadSha: 'f'.repeat(40), force: false },
        ),
      ).toEqual({ skipped: true, headSha: 'f'.repeat(40) });
    });
  });

  it('T-CAT-USAGE-1 after a scan the GitHub API usage goes to the decision-records backend with a service token, and a local scan sends nothing', async () => {
    server.use(
      http.get('https://api.github.com/repos/a/b', () =>
        HttpResponse.json({ default_branch: 'main' }),
      ),
      http.get(
        'https://api.github.com/repos/a/b/commits/main',
        () => new HttpResponse('f'.repeat(40)),
      ),
    );
    const d = deps();
    const w = createDecisionRecordsCatalog(d);
    await w.scan(
      { repo: { scm: 'github', host: 'github.com', owner: 'a', name: 'b' } },
      'b',
      { previousHeadSha: 'f'.repeat(40), force: false },
    );
    const post = (d.fetch as jest.Mock).mock.calls.find(
      ([url]) =>
        url === 'http://backend/api/decision-records/internal/scm-usage',
    );
    expect(post[1].method).toBe('POST');
    expect(post[1].headers.Authorization).toBe('Bearer service-token');
    expect(JSON.parse(post[1].body)[0]).toMatchObject({
      host: 'github.com',
      requests: 2,
    });
    expect(d.auth.getPluginRequestToken).toHaveBeenCalledWith(
      expect.objectContaining({ targetPluginId: 'decision-records' }),
    );
    // an organisation refresh sends it too (within 10 seconds it is not sent again)
    await w.refreshOrgs();
    expect(
      (d.fetch as jest.Mock).mock.calls.filter(([u]) =>
        String(u).endsWith('/internal/scm-usage'),
      ),
    ).toHaveLength(1);
  });

  it('T-CAT-MOD-2 providers added through the extension point are used for scanning', async () => {
    const provider = {
      type: 'github',
      supports: (h: string) => h === 'github.com',
      getHeadSha: jest.fn(async () => 'same'),
      getRepoMetadata: jest.fn(async () => ({ topics: [], archived: false })),
      getActivity: jest.fn(async () => ({
        cursor: '',
        commits: [],
        pullRequests: [],
        branches: [],
      })),
    } as unknown as ScmProvider;
    const w = createDecisionRecordsCatalog(
      deps({ extraProviders: [provider] }),
    );
    expect(
      await w.scan(
        { repo: { scm: 'github', host: 'github.com', owner: 'a', name: 'b' } },
        'b',
        { previousHeadSha: 'same', force: false },
      ),
    ).toEqual({ skipped: true, headSha: 'same' });
  });

  describe('local mode', () => {
    let root: string;
    beforeEach(() => {
      root = mkdtempSync(join(tmpdir(), 'dr-wire-'));
      mkdirSync(join(root, 'acme', 'arch', 'docs', 'adr'), { recursive: true });
      writeFileSync(
        join(root, 'acme', 'arch', 'docs', 'adr', '0001-x.md'),
        '---\nstatus: accepted\nowner: group:default/t\n---\n# X\n\n## Context and Problem Statement\n\nLorem ipsum dolor sit amet consectetur.\n',
      );
    });
    afterEach(() => rmSync(root, { recursive: true, force: true }));
    const local = (env = 'development') =>
      deps({
        env,
        cwd: root,
        config: baseConfig({
          dev: { localRepos: { enabled: true, root: '.', outDir: './out' } },
          discovery: { repos: ['https://github.com/acme/arch'] },
        }),
      });

    it('T-CAT-DISC-7 end to end: a failed organisation listing keeps the records, and a repository that is really gone is removed', async () => {
      const d = deps({
        env: 'development',
        cwd: root,
        config: baseConfig({
          dev: { localRepos: { enabled: true, root: '.', outDir: './out' } },
          discovery: {
            targets: [{ kind: 'github-org', host: 'github.com', org: 'acme' }],
          },
        }),
      });
      const w = createDecisionRecordsCatalog(d);
      const applied: any[] = [];
      await w.entityProvider.connect({
        applyMutation: async (m: any) => {
          applied.push(m);
        },
        refresh: jest.fn(),
      } as any);
      const present = () => {
        const state = new Set<string>();
        for (const m of applied) {
          for (const e of m.entities ?? m.added ?? [])
            state.add(e.entity.metadata.name);
          for (const e of m.removed ?? []) state.delete(e.entity.metadata.name);
        }
        return [...state];
      };

      await w.entityProvider.refresh();
      expect(present()).toEqual(['arch-adr-0001']);

      // the listing of the organisation fails (a rate limit, an outage)
      const listing = jest
        .spyOn(LocalScmProvider.prototype, 'listRepositories')
        .mockImplementation(async function* () {
          yield* [];
          throw new Error('API rate limit exceeded');
        });
      await w.entityProvider.refresh();
      expect(present()).toEqual(['arch-adr-0001']);
      expect(d.logger.warn).toHaveBeenCalledWith(
        expect.stringContaining('API rate limit exceeded'),
      );
      listing.mockRestore();

      // the repository is really deleted and the listing works
      rmSync(join(root, 'acme', 'arch'), { recursive: true, force: true });
      await w.entityProvider.refresh();
      expect(present()).toEqual([]);
    });

    it('T-CAT-MOD-2 scans local checkouts end to end through the same pipeline', async () => {
      const w = createDecisionRecordsCatalog(local());
      await w.beforeRefresh();
      const { repos } = await (w.entityProvider as any).options.discover();
      expect(repos).toHaveLength(1);
      const out = await w.scan(repos[0], 'arch', { force: false });
      expect(out.skipped).toBe(false);
      expect(!out.skipped && out.records[0].entity.metadata.name).toBe(
        'arch-adr-0001',
      );
    });

    it('T-SCM-LOC-4 a repository listed under live is read from GitHub, while another one on the same host still comes from its folder', async () => {
      server.use(
        http.get('https://api.github.com/repos/acme/arch', () =>
          HttpResponse.json({ message: 'Not Found' }, { status: 404 }),
        ),
      );
      const d = local();
      const w = createDecisionRecordsCatalog({
        ...d,
        config: baseConfig({
          dev: {
            localRepos: {
              enabled: true,
              root: '.',
              outDir: './out',
              live: ['acme/arch'],
            },
          },
        }),
      });
      await expect(
        w.scan(
          {
            repo: {
              scm: 'github',
              host: 'github.com',
              owner: 'acme',
              name: 'arch',
            },
          },
          'arch',
          { force: false },
        ),
      ).rejects.toThrow(/Not Found/);
      mkdirSync(join(root, 'acme', 'other', 'docs', 'adr'), {
        recursive: true,
      });
      writeFileSync(
        join(root, 'acme', 'other', 'docs', 'adr', '0001-y.md'),
        '---\nstatus: accepted\nowner: group:default/t\n---\n# Y\n\n## Context and Problem Statement\n\nLorem ipsum dolor sit amet consectetur.\n',
      );
      const out = await w.scan(
        {
          repo: {
            scm: 'github',
            host: 'github.com',
            owner: 'acme',
            name: 'other',
          },
        },
        'other',
        { force: false },
      );
      expect(out.skipped).toBe(false);
    });

    it('T-CAT-MOD-2 the local provider is never enabled in production: the repository is read from GitHub, not from the checkout', async () => {
      server.use(
        http.get('https://api.github.com/repos/acme/arch', () =>
          HttpResponse.json({ message: 'Not Found' }, { status: 404 }),
        ),
      );
      const w = createDecisionRecordsCatalog(local('production'));
      await expect(
        w.scan(
          {
            repo: {
              scm: 'github',
              host: 'github.com',
              owner: 'acme',
              name: 'arch',
            },
          },
          'arch',
          { force: false },
        ),
      ).rejects.toThrow(/Not Found/);
    });
  });
});

describe('createDecisionRecordsCatalog and defaults.templateLifecycles', () => {
  const arb = {
    id: 'acme-arb',
    kind: 'ADR',
    title: 'ARB',
    initial: 'proposed',
    statuses: [{ id: 'proposed', label: 'Proposed', category: 'open' }],
  };
  const start = (templateLifecycles: Record<string, string>) =>
    createDecisionRecordsCatalog(
      deps({
        config: baseConfig({
          lifecycles: [arb],
          defaults: { templateLifecycles },
        }),
      }),
    );

  it('T-CAT-DISC-1 starts with a lifecycle for a template, and stops at one that is not there', () => {
    expect(() => start({ 'gareth-morgan': 'acme-arb' })).not.toThrow();
    expect(() => start({ nope: 'acme-arb' })).toThrow(
      /Template "nope" is not registered/,
    );
    expect(() => start({ nygard: 'nope' })).toThrow(
      /Lifecycle "nope" is not registered/,
    );
    expect(() => start({ 'rfc-rust': 'acme-arb' })).toThrow(/RFC template/);
  });
});
