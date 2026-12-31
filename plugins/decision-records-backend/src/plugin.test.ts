import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import {
  coreServices,
  createBackendModule,
  createServiceFactory,
} from '@backstage/backend-plugin-api';
import {
  decisionPublishersExtensionPoint,
  decisionRenderersExtensionPoint,
  decisionAuthoringScmExtensionPoint,
  type PublishResult,
} from '@gpachnanda/plugin-decision-records-node';
import request from 'supertest';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import orgUnitsPlugin from '@gpachnanda/plugin-org-units-backend';
import { decisionRecordsPlugin } from './plugin';

const adr = {
  apiVersion: 'decisions.backstage.io/v1alpha1',
  kind: 'ADR',
  metadata: { name: 'a1' },
  spec: {
    status: 'accepted',
    statusCategory: 'accepted',
    lifecycle: 'l',
    template: 'madr',
    completeness: 1,
    diagrams: [],
    scope: 's',
    location: 'central',
    org: 'group:default/fin',
    owner: 'group:default/t',
  },
};

async function boot(extra: Record<string, unknown> = {}) {
  const queryEntities = jest.fn(async (req: any) => ({
    items: req.filter?.kind === 'Component' ? [] : [adr],
    pageInfo: {},
  }));
  // the caller may see every entity, which is what these tests were written for
  const getEntitiesByRefs = jest.fn(async (req: any) => ({
    items: req.entityRefs.map(() => adr),
  }));
  return startTestBackend({
    features: [
      decisionRecordsPlugin,
      orgUnitsPlugin,
      mockServices.rootConfig.factory({
        data: {
          orgUnits: {
            units: [
              { id: 'fin', name: 'Fintech', type: 'org' },
              { id: 'pay', name: 'Pay', type: 'sub-org', parent: 'fin' },
            ],
          },
          decisionRecords: {
            metrics: { staleProposalDays: 10, cacheSeconds: 5 },
            ...extra,
          },
        },
      }),
      createServiceFactory({
        service: catalogServiceRef,
        deps: {},
        factory: () => ({ queryEntities, getEntitiesByRefs } as never),
      }),
    ],
  });
}

let recordText = '# Hello';

describe('decisionRecordsPlugin', () => {
  it('T-BE-PLUG-1 boots, migrates, and reads the org tree from the org-units plugin', async () => {
    const { server } = await boot();
    const api = request(server);
    const user = mockCredentials.user.header();
    expect((await api.get('/api/decision-records/health')).body).toEqual({
      status: 'ok',
    });
    // the tree is edited in the org-units plugin ...
    expect(
      (
        await api
          .post('/api/org-units/units')
          .set('Authorization', user)
          .send({ id: 'ops', name: 'Ops', type: 'team', parentId: 'fin' })
      ).status,
    ).toBe(201);
    // ... and the decisions plugin shows it, read-only
    const list = await api
      .get('/api/decision-records/org-units')
      .set('Authorization', user);
    expect(list.body.items.map((u: any) => u.id)).toEqual([
      'fin',
      'pay',
      'ops',
    ]);
    expect(
      (
        await api
          .post('/api/decision-records/org-units')
          .set('Authorization', user)
          .send({ id: 'x', name: 'X', type: 'org' })
      ).status,
    ).toBe(404);
    const m = await api
      .get('/api/decision-records/metrics/dashboard?unit=fin')
      .set('Authorization', user);
    expect(m.body.kpis.records).toBe(1);
  });

  it('T-BE-PLUG-2 maps repositories with rules on units that exist, and refuses unknown units', async () => {
    const { server } = await boot();
    const api = request(server);
    const user = mockCredentials.user.header();
    const rule = await api
      .post('/api/decision-records/org-units/pay/rules')
      .set('Authorization', user)
      .send({ kind: 'github-topic', value: 'payments' });
    expect(rule.status).toBe(201);
    const rules = await api
      .get('/api/decision-records/internal/org-rules')
      .set('Authorization', mockCredentials.service.header());
    expect(rules.body.items).toMatchObject([
      { unitId: 'pay', kind: 'github-topic', value: 'payments' },
    ]);
    expect(
      (
        await api
          .post('/api/decision-records/org-units/nope/rules')
          .set('Authorization', user)
          .send({ kind: 'github-topic', value: 'x' })
      ).status,
    ).toBe(404);
  });

  it('T-BE-PLUG-5 works without the org-units plugin: an empty tree, every record in the whole company', async () => {
    const { server } = await startTestBackend({
      features: [
        decisionRecordsPlugin,
        createServiceFactory({
          service: catalogServiceRef,
          deps: {},
          factory: () =>
            ({
              queryEntities: async () => ({ items: [adr], pageInfo: {} }),
            } as never),
        }),
      ],
    });
    const user = mockCredentials.user.header();
    expect(
      (
        await request(server)
          .get('/api/decision-records/org-units')
          .set('Authorization', user)
      ).body,
    ).toEqual({ items: [] });
    expect(
      (
        await request(server)
          .get('/api/decision-records/metrics/dashboard')
          .set('Authorization', user)
      ).body.kpis.records,
    ).toBe(1);
  });

  it('T-BE-PLUG-3 serves finding descriptions from the defaults and the decisionRecords.findings configuration', async () => {
    const { server } = await boot({
      findings: {
        NO_NUMBER: { label: 'Missing ADR number' },
        ACME_NO_OWNER: { label: 'No owner' },
      },
    });
    const r = await request(server)
      .get('/api/decision-records/findings')
      .set('Authorization', mockCredentials.user.header());
    const byCode = (c: string) => r.body.items.find((f: any) => f.code === c);
    expect(byCode('NO_NUMBER').label).toBe('Missing ADR number');
    expect(byCode('ACME_NO_OWNER').label).toBe('No owner');
    expect(byCode('NO_STATUS').label).toBe('No status');
  });

  it('T-BE-PLUG-4 serves configured lifecycles and templates next to the built-in ones, with the configured default', async () => {
    const { server } = await boot({
      lifecycles: [
        {
          id: 'acme-arb',
          kind: 'ADR',
          title: 'Architecture Review Board',
          initial: 'proposed',
          statuses: [
            { id: 'proposed', label: 'Proposed', category: 'open' },
            { id: 'ratified', label: 'Ratified', category: 'accepted' },
          ],
        },
      ],
      templates: [
        {
          id: 'acme-adr',
          kind: 'ADR',
          title: 'Acme ADR',
          description: 'Our ADR',
          sections: [{ heading: 'Decision', required: true }],
          skeleton: '# {{title}}\n\n## Decision\n',
          statusFrom: 'frontmatter',
        },
      ],
      defaults: { lifecycles: { ADR: 'acme-arb' } },
    });
    const get = (path: string) =>
      request(server)
        .get(`/api/decision-records${path}`)
        .set('Authorization', mockCredentials.user.header());
    const lifecycles = await get('/lifecycles?kind=ADR');
    expect(lifecycles.body.items.map((l: any) => l.id)).toContain('acme-arb');
    const templates = await get('/templates?kind=ADR');
    expect(templates.body.items.map((t: any) => t.id)).toEqual(
      expect.arrayContaining(['madr-4-full', 'acme-adr']),
    );
  });

  it('T-BE-PLUG-4 serves the lifecycle that the configuration gives a template, and the one a template brings', async () => {
    const { server } = await boot({
      lifecycles: [
        {
          id: 'acme-arb',
          kind: 'ADR',
          title: 'Architecture Review Board',
          initial: 'proposed',
          statuses: [{ id: 'proposed', label: 'Proposed', category: 'open' }],
        },
      ],
      defaults: { templateLifecycles: { nygard: 'acme-arb' } },
    });
    const templates = await request(server)
      .get('/api/decision-records/templates?kind=ADR')
      .set('Authorization', mockCredentials.user.header());
    const lifecycleOf = (id: string) =>
      templates.body.items.find((t: any) => t.id === id).defaultLifecycle;
    expect(lifecycleOf('nygard')).toBe('acme-arb');
    expect(lifecycleOf('gareth-morgan')).toBe('gareth-morgan');
    expect(lifecycleOf('madr-4-full')).toBeUndefined();
    await expect(
      boot({ defaults: { templateLifecycles: { nygard: 'ghost' } } }),
    ).rejects.toThrow(/Lifecycle "ghost" is not registered/);
  });

  it('refuses to start when the lifecycle or template configuration is invalid', async () => {
    await expect(boot({ lifecycles: [{ id: 'bad' }] })).rejects.toThrow();
    await expect(boot({ templates: [{ id: 'bad' }] })).rejects.toThrow();
  });

  it('T-MET-COV-1 uses the configured health weights, and refuses out-of-range ones at startup', async () => {
    const { server } = await boot({
      metrics: { weights: { missingOwner: 40 } },
    });
    const r = await request(server)
      .get('/api/decision-records/metrics/scoring')
      .set('Authorization', mockCredentials.user.header());
    expect(
      r.body.items.find((i: any) => i.id === 'missing-owner').maxPoints,
    ).toBe(40);
    expect(
      r.body.items.find((i: any) => i.id === 'completeness').maxPoints,
    ).toBe(25);
    await expect(
      boot({ metrics: { weights: { missingOwner: 500 } } }),
    ).rejects.toThrow();
  });

  it('T-MET-SLA-1 T-MET-CMP-1 T-MET-CMP-3 reads the review SLA, compliance and action settings, and refuses bad ones at startup', async () => {
    const { server } = await boot({
      metrics: {
        reviewSla: { firstReviewHours: 24, excludeWeekends: false },
        compliance: { minCompleteness: 90 },
        actions: { NO_STATUS: { label: 'Pick a status' } },
        impact: { reachCap: 3 },
      },
    });
    const r = await request(server)
      .get('/api/decision-records/metrics/compliance')
      .set('Authorization', mockCredentials.user.header());
    expect(r.status).toBe(200);
    const sla = await request(server)
      .get('/api/decision-records/metrics/sla')
      .set('Authorization', mockCredentials.user.header());
    expect(sla.status).toBe(200);
    expect(
      (
        await request(server)
          .get('/api/decision-records/metrics/impact')
          .set('Authorization', mockCredentials.user.header())
      ).status,
    ).toBe(200);
    expect(sla.body.summary.counts).toEqual({
      ok: 0,
      'at-risk': 0,
      breached: 0,
    });
    await expect(
      boot({ metrics: { reviewSla: { firstReviewHours: -1 } } }),
    ).rejects.toThrow();
    await expect(
      boot({ metrics: { compliance: { minCompleteness: 500 } } }),
    ).rejects.toThrow();
    await expect(
      boot({ metrics: { impact: { weights: { reach: 1 } } } }),
    ).rejects.toThrow();
    await expect(
      boot({ metrics: { actions: { NO_STATUS: { label: 5 } } } }),
    ).rejects.toThrow();
  });

  it('T-MET-ATT-7 reads the attention settings, serves the list they rank, and refuses bad ones at startup', async () => {
    const { server } = await boot({
      metrics: {
        attention: { rank: 'score', thresholds: { minBusFactor: 3 } },
      },
    });
    const r = await request(server)
      .get('/api/decision-records/metrics/attention?kind=adr')
      .set('Authorization', mockCredentials.user.header());
    expect(r.status).toBe(200);
    expect(r.body.rank).toBe('score');
    await expect(
      boot({ metrics: { attention: { rank: 'best' } } }),
    ).rejects.toThrow(/attention/);
  });

  it('T-MET-TXT-1 T-MET-TXT-3 reads the wording settings for checks, impact factors and page paragraphs, and refuses bad ones at startup', async () => {
    const { server } = await boot({
      metrics: {
        checks: { 'missing-owner': { label: 'Nobody answers for it' } },
        impact: { factors: { reach: { label: 'Spread' } } },
        pages: { impact: 'Our words.' },
      },
    });
    const about = await request(server)
      .get('/api/decision-records/about')
      .set('Authorization', mockCredentials.user.header());
    expect(about.status).toBe(200);
    expect(about.body.pageNotes.impact).toBe('Our words.');
    await expect(
      boot({ metrics: { checks: { luck: { label: 'x' } } } }),
    ).rejects.toThrow();
    await expect(
      boot({ metrics: { pages: { other: 'x' } } }),
    ).rejects.toThrow();
    await expect(
      boot({ metrics: { impact: { factors: { luck: { label: 'x' } } } } }),
    ).rejects.toThrow();
  });

  it('T-MET-TBL-2 serves the table settings in /about, and refuses bad ones at startup', async () => {
    const { server } = await boot({
      tables: {
        impact: { defaultSort: { column: 'score', descending: true } },
      },
    });
    const about = await request(server)
      .get('/api/decision-records/about')
      .set('Authorization', mockCredentials.user.header());
    expect(about.body.tables).toEqual({
      impact: { defaultSort: { column: 'score', descending: true } },
    });
    await expect(boot({ tables: { 'Bad Id': {} } })).rejects.toThrow();
  });

  it('refuses to start when the findings configuration is invalid', async () => {
    await expect(
      boot({ findings: { lower_case: { label: 'x' } } }),
    ).rejects.toThrow();
  });

  it('computes metrics from catalog entities for the configured units', async () => {
    const { server } = await boot();
    const r = await request(server)
      .get('/api/decision-records/metrics/dashboard?unit=fin')
      .set('Authorization', mockCredentials.user.header());
    expect(r.status).toBe(200);
    expect(r.body.kpis.records).toBe(1);
  });

  it('serves record bodies from local checkouts in development mode', async () => {
    const root = mkdtempSync(join(tmpdir(), 'repos-'));
    mkdirSync(join(root, 'acme/arch/docs'), { recursive: true });
    writeFileSync(
      join(root, 'acme/arch/docs/0001.md'),
      '---\nstatus: accepted\n---\n# Local body',
    );
    const entity = {
      ...adr,
      metadata: {
        name: 'a1',
        annotations: {
          'decisions.backstage.io/source-location':
            'url:https://github.com/acme/arch/blob/main/docs/0001.md',
          'backstage.io/managed-by-location':
            'url:https://github.com/acme/arch/blob/main/docs/0001.md',
        },
      },
    };
    const { server } = await startTestBackend({
      features: [
        decisionRecordsPlugin,
        mockServices.rootConfig.factory({
          data: {
            decisionRecords: { dev: { localRepos: { enabled: true, root } } },
          },
        }),
        createServiceFactory({
          service: catalogServiceRef,
          deps: {},
          factory: () =>
            ({
              queryEntities: async () => ({ items: [], pageInfo: {} }),
              getEntityByRef: async () => entity,
            } as never),
        }),
      ],
    });
    const r = await request(server)
      .get('/api/decision-records/records/adr/default/a1/body')
      .set('Authorization', mockCredentials.user.header());
    expect(r.body.markdown).toBe('# Local body');
  });

  it('T-BE-ABOUT-1 says where the figures come from: demo, mixed (some repositories live) or scm', async () => {
    const about = async (dev?: {
      enabled: boolean;
      root: string;
      live?: string[];
    }) => {
      const { server } = await startTestBackend({
        features: [
          decisionRecordsPlugin,
          mockServices.rootConfig.factory({
            data: { decisionRecords: dev ? { dev: { localRepos: dev } } : {} },
          }),
        ],
      });
      return (
        await request(server)
          .get('/api/decision-records/about')
          .set('Authorization', mockCredentials.user.header())
      ).body.dataSource;
    };
    expect(await about()).toBe('scm');
    expect(await about({ enabled: true, root: '/x' })).toBe('demo');
    expect(
      await about({ enabled: true, root: '/x', live: ['backstage/backstage'] }),
    ).toBe('mixed');
  });

  it('T-BE-VIS-5 end to end: the metrics list only what the catalog lets the caller see', async () => {
    const two = { ...adr, metadata: { name: 'a2' } };
    const catalog = {
      queryEntities: async (req: any) => ({
        items: req.filter?.kind === 'Component' ? [] : [adr, two],
        pageInfo: {},
      }),
      // the caller may read a1 but not a2
      getEntitiesByRefs: async (req: any) => ({
        items: req.entityRefs.map((r: string) =>
          r === 'adr:default/a2' ? undefined : adr,
        ),
      }),
    };
    const { server } = await startTestBackend({
      features: [
        decisionRecordsPlugin,
        createServiceFactory({
          service: catalogServiceRef,
          deps: {},
          factory: () => catalog as never,
        }),
      ],
    });
    const r = await request(server)
      .get('/api/decision-records/metrics/health')
      .set('Authorization', mockCredentials.user.header());
    expect(r.status).toBe(200);
    expect(r.body.items.map((i: any) => i.ref)).toEqual(['adr:default/a1']);
    expect(r.body.total).toBe(1);
  });

  it('works with no orgs in config', async () => {
    const { server } = await startTestBackend({
      features: [
        decisionRecordsPlugin,
        createServiceFactory({
          service: catalogServiceRef,
          deps: {},
          factory: () =>
            ({
              queryEntities: async () => ({ items: [], pageInfo: {} }),
            } as never),
        }),
      ],
    });
    const r = await request(server)
      .get('/api/decision-records/metrics/dashboard')
      .set('Authorization', mockCredentials.user.header());
    // say what the backend answered, so a failure shows its cause and not "cannot read records"
    expect({ status: r.status, error: r.body.error?.message }).toEqual({
      status: 200,
      error: undefined,
    });
    expect(r.body.kpis.records).toBe(0);
  });

  describe('POST /records/pr', () => {
    const body = (over = {}) => ({
      kind: 'ADR',
      templateId: 'madr-4-full',
      target: 'central',
      title: 'Use Postgres',
      sections: {
        'Context and Problem Statement': 'We need a transactional store.',
        'Considered Options': '* Postgres\n* DynamoDB',
        'Decision Outcome': 'Chosen option: "Postgres", because ACID.',
      },
      ...over,
    });

    async function bootAuthoring(
      authoring: Record<string, unknown> = {},
      entities: Record<string, unknown> = {},
      dev: Record<string, unknown> = {},
    ) {
      const opened: any[] = [];
      const provider = {
        type: 'github',
        supports: (h: string) => h === 'github.com',
        openPullRequest: async (r: any) => {
          opened.push(r);
          return {
            url: `https://github.com/pull/${opened.length}`,
            number: opened.length,
            branch: r.branchName,
          };
        },
      };
      const pages: any[] = [
        {
          items: [
            {
              metadata: {
                annotations: {
                  'backstage.io/managed-by-location':
                    'url:https://github.com/acme/decisions/blob/main/docs/adr/0001-a.md',
                },
              },
              spec: { number: 4 },
            },
            {
              metadata: {
                annotations: {
                  'backstage.io/managed-by-location':
                    'url:https://github.com/acme/other/blob/main/x.md',
                },
              },
              spec: { number: 40 },
            },
            { metadata: {}, spec: {} },
          ],
          pageInfo: { nextCursor: 'next' },
        },
        {
          items: [
            {
              metadata: {
                annotations: {
                  'backstage.io/managed-by-location':
                    'url:https://github.com/acme/decisions/blob/main/docs/adr/0006-b.md',
                },
              },
              spec: { number: 6 },
            },
          ],
          pageInfo: {},
        },
      ];
      const queryEntities = jest.fn(async (req: any) => {
        if (req.filter?.kind === 'Component')
          return { items: [], pageInfo: {} };
        return req.cursor ? pages[1] : pages[0];
      });
      const getEntityByRef = jest.fn(async (ref: string) => entities[ref]);
      const { server } = await startTestBackend({
        features: [
          decisionRecordsPlugin,
          createBackendModule({
            pluginId: 'decision-records',
            moduleId: 'test-scm',
            register(env) {
              env.registerInit({
                deps: { scm: decisionAuthoringScmExtensionPoint },
                async init({ scm }) {
                  scm.addScmProvider(provider as never);
                },
              });
            },
          }),
          mockServices.rootConfig.factory({
            data: {
              decisionRecords: {
                authoring: {
                  centralRepo: 'github.com/acme/decisions',
                  allowedRepos: [
                    'github.com/acme/decisions',
                    'github.com/acme/payments-api',
                  ],
                  ...(authoring as Record<string, unknown>),
                },
                dev: dev as never,
              },
            },
          }),
          createServiceFactory({
            service: catalogServiceRef,
            deps: {},
            factory: () => ({ queryEntities, getEntityByRef } as never),
          }),
        ],
      });
      return { api: request(server), opened };
    }
    const post = (api: any, b: unknown) =>
      api
        .post('/api/decision-records/records/pr')
        .set('Authorization', mockCredentials.user.header())
        .send(b);

    it('T-BE-PLUG-2 opens a PR in the central repo, numbered after git and open branches, and audits it', async () => {
      const { api, opened } = await bootAuthoring();
      const res = await post(api, body());
      expect(res.status).toBe(201);
      expect(opened[0].branchName).toBe('adr/0007-use-postgres');
      expect(opened[0].body).toContain(
        'https://github.com/acme/decisions/blob/adr/0007-use-postgres/docs/adr/0007-use-postgres.md',
      );
    });

    it('lets a service principal open a PR, attributed to the plugin', async () => {
      const { api, opened } = await bootAuthoring();
      const res = await api
        .post('/api/decision-records/records/pr')
        .set('Authorization', mockCredentials.service.header())
        .send(body());
      expect(res.status).toBe(201);
      expect(opened).toHaveLength(1);
    });

    it('opens the PR in the component repository found from its source location', async () => {
      const { api, opened } = await bootAuthoring(
        {},
        {
          'component:default/payments-api': {
            metadata: {
              annotations: {
                'backstage.io/source-location':
                  'url:https://github.com/acme/payments-api/tree/main/',
              },
            },
          },
        },
      );
      const res = await post(
        api,
        body({
          target: 'component',
          componentRef: 'component:default/payments-api',
        }),
      );
      expect(res.status).toBe(201);
      expect(opened[0].repo).toMatchObject({
        owner: 'acme',
        name: 'payments-api',
      });
    });

    it('understands the demo local:// source location', async () => {
      const { api, opened } = await bootAuthoring(
        {},
        {
          'component:default/payments-api': {
            metadata: {
              annotations: {
                'backstage.io/source-location':
                  'url:local://acme/payments-api/',
              },
            },
          },
        },
      );
      const res = await post(
        api,
        body({
          target: 'component',
          componentRef: 'component:default/payments-api',
        }),
      );
      expect(res.status).toBe(201);
      expect(opened[0].repo).toMatchObject({
        host: 'github.com',
        owner: 'acme',
        name: 'payments-api',
      });
    });

    it('answers 400 when the repository cannot be worked out', async () => {
      const { api } = await bootAuthoring(
        { centralRepo: undefined },
        {
          'component:default/no-source': { metadata: {} },
          'component:default/odd': {
            metadata: {
              annotations: {
                'backstage.io/source-location': 'url:local://acme',
              },
            },
          },
        },
      );
      const status = async (b: unknown) => (await post(api, b)).status;
      expect(await status(body())).toBe(400);
      expect(await status(body({ centralRepo: 'nonsense' }))).toBe(400);
      expect(await status(body({ target: 'component' }))).toBe(400);
      expect(
        await status(
          body({
            target: 'component',
            componentRef: 'component:default/missing',
          }),
        ),
      ).toBe(400);
      expect(
        await status(
          body({
            target: 'component',
            componentRef: 'component:default/no-source',
          }),
        ),
      ).toBe(400);
      expect(
        await status(
          body({ target: 'component', componentRef: 'component:default/odd' }),
        ),
      ).toBe(400);
    });

    it('answers 400 when no integration handles the repository host', async () => {
      const { api, opened } = await bootAuthoring({
        centralRepo: 'git.example.com/acme/decisions',
        allowedRepos: ['git.example.com/acme/decisions'],
      });
      const res = await post(api, body());
      expect(res.status).toBe(400);
      expect(res.body.error.message).toMatch(/git\.example\.com/);
      expect(opened).toHaveLength(0);
    });

    it('refuses proposals when authoring is read-only', async () => {
      const { api } = await bootAuthoring({ mode: 'readonly' });
      expect((await post(api, body())).status).toBe(403);
    });
  });
});

describe('decisionRecordsPlugin publishing', () => {
  // whether a source control provider handles the repository host; if none does it is taken to be GitHub
  let knownHost = true;
  const location = 'url:https://github.com/acme/pay/blob/main/docs/adr/1.md';
  const record = {
    ...adr,
    metadata: {
      name: 'a1',
      annotations: {
        'decisions.backstage.io/source-location': location,
        'backstage.io/managed-by-location': location,
        'decisions.backstage.io/repo': 'github.com/acme/pay',
        'decisions.backstage.io/content-hash': 'h1',
      },
    },
  };

  async function start(
    confluence: Record<string, unknown>,
    answer: () => Promise<PublishResult> = async () => ({
      status: 'published',
      externalId: '1',
      version: 1,
    }),
  ) {
    const publish = jest.fn(answer);
    const { server } = await startTestBackend({
      features: [
        decisionRecordsPlugin,
        createBackendModule({
          pluginId: 'decision-records',
          moduleId: 'test-publisher',
          register(env) {
            env.registerInit({
              deps: {
                publishers: decisionPublishersExtensionPoint,
                renderers: decisionRenderersExtensionPoint,
                scm: decisionAuthoringScmExtensionPoint,
              },
              async init({ publishers, scm, renderers }) {
                publishers.addPublisher({ id: 'confluence', publish });
                renderers.addRenderer({
                  id: 'test',
                  supports: () => true,
                  render: async () => Buffer.from('drawn'),
                });
                scm.addScmProvider({
                  type: 'github',
                  supports: () => knownHost,
                } as never);
              },
            });
          },
        }),
        mockServices.rootConfig.factory({
          data: {
            decisionRecords: {
              publishers: {
                confluence: {
                  enabled: true,
                  allowedSpaces: ['ARCH'],
                  defaultSpace: 'ARCH',
                  ...confluence,
                },
              },
            },
          },
        }),
        createServiceFactory({
          service: coreServices.urlReader,
          deps: {},
          factory: () =>
            ({
              readUrl: async () => ({
                buffer: async () => Buffer.from(recordText),
              }),
            } as never),
        }),
        createServiceFactory({
          service: catalogServiceRef,
          deps: {},
          factory: () =>
            ({
              queryEntities: async () => ({ items: [], pageInfo: {} }),
              getEntityByRef: async () => record,
              getEntities: async () => ({ items: [record] }),
            } as never),
        }),
      ],
    });
    return { server, publish };
  }

  it('T-BE-PUB-8 draws a diagram with a renderer a module registered', async () => {
    recordText = '```mermaid\ngraph TD\n```';
    const { server, publish } = await start({});
    await request(server)
      .post('/api/decision-records/records/adr/default/a1/publish/confluence')
      .set('Authorization', mockCredentials.user.header())
      .send({});
    recordText = '# Hello';
    expect((publish.mock.calls[0] as unknown[])[0]).toMatchObject({
      diagrams: [{ png: Buffer.from('drawn') }],
    });
  });

  it('T-BE-PUB-1 publishes a record through a publisher a module registered', async () => {
    const { server, publish } = await start({});
    const out = await request(server)
      .post('/api/decision-records/records/adr/default/a1/publish/confluence')
      .set('Authorization', mockCredentials.user.header())
      .send({});
    expect(out.body).toMatchObject({ status: 'published', externalId: '1' });
    expect(publish).toHaveBeenCalledWith(
      expect.objectContaining({ markdown: '# Hello', visibility: 'private' }),
      expect.anything(),
      undefined,
    );
  });

  it('T-BE-PUB-3 retries a failing publisher and then warns, and lists the targets', async () => {
    knownHost = false;
    const { server, publish } = await start({}, async () => ({
      status: 'failed',
    }));
    const user = mockCredentials.user.header();
    const out = await request(server)
      .post('/api/decision-records/records/adr/default/a1/publish/confluence')
      .set('Authorization', user)
      .send({});
    expect(out.body.warnings).toEqual(['PUBLISH_FAILED']);
    expect(publish).toHaveBeenCalledTimes(3);
    const targets = await request(server)
      .get('/api/decision-records/publish/targets')
      .set('Authorization', user);
    expect(targets.body.publishers[0].id).toBe('confluence');
  });

  it("T-BE-PUB-2 runs the automatic publish on the publisher's schedule", async () => {
    const { publish } = await start({
      mode: 'auto',
      schedule: {
        frequency: { seconds: 1 },
        timeout: { seconds: 30 },
      },
    });
    for (let i = 0; i < 100 && publish.mock.calls.length === 0; i++)
      await new Promise(r => setTimeout(r, 100));
    expect(publish).toHaveBeenCalled();
  });
});
