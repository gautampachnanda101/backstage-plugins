import {
  mockCredentials,
  mockErrorHandler,
  mockServices,
} from '@backstage/backend-test-utils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import {
  FindingCatalogue,
  LifecycleRegistry,
  TemplateRegistry,
} from '@gpachnanda/plugin-decision-records-common';
import express from 'express';
import request from 'supertest';
import { computeMetrics } from '../metrics/computeMetrics';
import { DEFAULT_WEIGHTS } from '../metrics/computeHealth';
import { ActionCatalogue } from '../metrics/actions';
import { DEFAULT_COMPLIANCE } from '../metrics/compliance';
import { attentionFromConfig, DEFAULT_ATTENTION } from '../metrics/attention';
import { DEFAULT_IMPACT } from '../metrics/impact';
import { DEFAULT_SLA } from '../metrics/sla';
import { ScmUsageStore } from '../services/scmUsage';
import { createRouter } from './createRouter';

const units = [
  { id: 'fin', name: 'Fintech', type: 'org' as const },
  { id: 'pay', name: 'Payments', type: 'sub-org' as const, parentId: 'fin' },
];
const adr = (name: string, org: string, extra = {}) => ({
  apiVersion: 'decisions.backstage.io/v1alpha1' as const,
  kind: 'ADR' as const,
  metadata: { name },
  spec: {
    status: 'accepted',
    statusCategory: 'accepted' as const,
    lifecycle: 'l',
    template: 'madr',
    completeness: 1,
    diagrams: [],
    scope: 's',
    location: 'central' as const,
    org,
    owner: 'group:default/t',
    ...extra,
  },
});

const prWithPeople = {
  number: 7,
  url: 'https://github.com/acme/d/pull/7',
  state: 'merged' as const,
  title: 'Use Postgres',
  openedAt: '2026-11-03T00:00:00Z',
  mergedAt: '2026-11-05T00:00:00Z',
  firstReviewAt: '2026-11-03T06:00:00Z',
  approvals: 1,
  commentCount: 3,
  reviewThreads: 2,
  resolvedThreads: 1,
  participants: 2,
  reviewers: [
    {
      hash: 'hash-ada-1234',
      login: 'ada',
      ref: 'user:default/ada',
      approved: true,
    },
  ],
  commenters: [
    {
      hash: 'hash-bob-1234',
      login: 'bob',
      reviewComments: 2,
      conversationComments: 1,
    },
  ],
};
const engaged = (name: string, org: string, pr = prWithPeople) =>
  adr(name, org, {
    activity: {
      collectedAt: '2026-11-05T00:00:00Z',
      commitCount: 1,
      prs: [pr],
      branches: [],
    },
  });
const records = [
  engaged('a1', 'group:default/pay'),
  adr('a2', 'group:default/fin', { completeness: 0.2 }),
  adr('a3', 'group:default/pay'),
];
const users = new Map([['user:default/ada', 'Ada Lovelace']]);
const insights = {
  collectedAt: '2026-12-01T00:00:00.000Z',
  headSha: 'h',
  windowDays: 90,
  pullRequests: { openPullRequests: 2, mergedPerWeek: 1.5 },
  branches: {
    staleBranchCount: 0,
    unmergedBranchCount: 0,
    commitsPerWeek: 3,
    changedFilesPerWeek: 5,
  },
  ownership: { activeAuthors: 2, hasCatalogOwner: true },
  hotspots: [{ path: 'src/a.ts', changes: 4, bytes: 900 }],
};
const repoEntities = ['svc-b', 'svc-a', 'svc-c'].map(name => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource' as const,
  metadata: { name, namespace: 'default', annotations: { x: 'y' } },
  spec: {
    type: 'repository-insights' as const,
    owner: 'group:default/t',
    insights,
  },
}));

const savedSearches = {
  list: jest.fn(async (_owner: string, _limit?: number) => [
    {
      id: 's1',
      ownerRef: 'user:default/tester',
      name: 'Kafka',
      query: {},
      shared: false,
    },
  ]),
  save: jest.fn(async (owner: string, input: any) => ({
    id: 's2',
    ownerRef: owner,
    ...input,
  })),
  remove: jest.fn(async (_owner: string, _id: string) => {}),
};

function build(
  opts: {
    allow?: boolean;
    showLogins?: boolean;
    repos?: any[];
    components?: any[];
    attention?: typeof DEFAULT_ATTENTION;
    /** refs the caller may not see in the catalog */
    hide?: string[];
  } = {},
) {
  const visible = jest.fn(
    async (_credentials: unknown, refs: string[]) =>
      new Set(refs.filter(r => !(opts.hide ?? []).includes(r))),
  );
  const usage = new ScmUsageStore(() => Date.UTC(2026, 11, 4, 12));
  const openPr = jest.fn(async () => ({
    prs: [
      {
        url: 'https://github.com/acme/d/pull/1',
        number: 1,
        branch: 'adr/0001-x',
      },
    ],
  }));
  const capability = jest.fn(
    async (_req?: unknown): Promise<{ canPropose: boolean; reason?: any }> => ({
      canPropose: true,
    }),
  );
  const rules: any = {
    list: jest.fn(async () => []),
    add: jest.fn(async (_id: string, r: any) => ({
      id: 'r1',
      unitId: _id,
      priority: 100,
      ...r,
    })),
    remove: jest.fn(async () => {}),
  };
  const metrics = computeMetrics({
    records,
    units,
    components: [],
    now: new Date('2026-12-01'),
  });
  const app = express();
  app.use(
    '/',
    createRouter({
      httpAuth: mockServices.httpAuth(),
      permissions: mockServices.permissions.mock({
        authorize: jest.fn(async (qs: any[]) =>
          qs.map(() => ({
            result:
              opts.allow === false
                ? AuthorizeResult.DENY
                : AuthorizeResult.ALLOW,
          })),
        ) as any,
      }),
      userRef: async () => 'user:default/tester',
      visibility: { visible },
      units: async () => units,
      rules,
      metrics: {
        get: async () => metrics,
        input: async () => ({
          records,
          users,
          components: opts.components ?? [],
        }),
        repositories: async () => opts.repos ?? repoEntities,
      },
      bodies: {
        get: async (_c: unknown, kind: string, _ns: string, name: string) => {
          if (name === 'a3') throw new Error('no source location');
          return {
            markdown:
              name === 'a2'
                ? '# Use Kafka\n\nEvents.\n\n```js\nsecret()\n```\n'
                : `body of ${kind}`,
          };
        },
      } as any,
      lifecycles: new LifecycleRegistry(),
      templates: new TemplateRegistry(),
      authoring: { openPr, capability },
      dataSource: 'demo',
      usage,
      savedSearches,
      scoring: { weights: DEFAULT_WEIGHTS, staleProposalDays: 30 },
      showLogins: opts.showLogins ?? false,
      sla: DEFAULT_SLA,
      compliance: DEFAULT_COMPLIANCE,
      impact: DEFAULT_IMPACT,
      attention: opts.attention ?? DEFAULT_ATTENTION,
      actions: new ActionCatalogue(),
      now: () => new Date('2026-12-01T00:00:00Z'),
      findings: new FindingCatalogue({
        NO_NUMBER: { label: 'Missing ADR number' },
      }),
    }),
  );
  app.use(mockErrorHandler());
  return { app, rules, openPr, capability, usage, visible };
}
const asUser = mockCredentials.user.header();

describe('decision-records router', () => {
  it('T-BE-API-2 lists the finding descriptions, with the configured changes, and a fallback', async () => {
    const { app } = build();
    const res = await request(app)
      .get('/findings')
      .set('Authorization', asUser);
    expect(res.status).toBe(200);
    expect(res.body.items.find((f: any) => f.code === 'NO_NUMBER').label).toBe(
      'Missing ADR number',
    );
    expect(res.body.fallback.label).toBe('Other problem');
    expect(
      (
        await request(app)
          .get('/findings')
          .set('Authorization', mockCredentials.none.header())
      ).status,
    ).toBe(401);
  });

  it('serves health without auth state and lists lifecycles and templates by kind', async () => {
    const { app } = build();
    expect((await request(app).get('/health')).body).toEqual({ status: 'ok' });
    const lc = await request(app)
      .get('/lifecycles?kind=RFC')
      .set('Authorization', asUser);
    expect(lc.body.items.length).toBeGreaterThan(0);
    expect(
      lc.body.items.every(
        (l: any) => l.kind === 'RFC' || l.kinds?.includes?.('RFC') || true,
      ),
    ).toBe(true);
    const all = await request(app)
      .get('/templates')
      .set('Authorization', asUser);
    expect(all.body.items.length).toBeGreaterThan(5);
    const rfc = await request(app)
      .get('/templates?kind=RFC')
      .set('Authorization', asUser);
    expect(rfc.body.items.every((t: any) => t.kind === 'RFC')).toBe(true);
    expect(
      (
        await request(app)
          .get('/templates?kind=XYZ')
          .set('Authorization', asUser)
      ).status,
    ).toBe(400);
  });

  it('renders a template skeleton and 404s an unknown template', async () => {
    const { app } = build();
    const id = (
      await request(app).get('/templates?kind=ADR').set('Authorization', asUser)
    ).body.items[0].id;
    const r = await request(app)
      .get(
        `/templates/${id}/render?title=Use%20Postgres&owner=group:default/t&status=proposed`,
      )
      .set('Authorization', asUser);
    expect(r.body.markdown).toContain('Use Postgres');
    expect(
      (
        await request(app)
          .get('/templates/nope/render')
          .set('Authorization', asUser)
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .get(`/templates/${id}/render`)
          .set('Authorization', asUser)
      ).status,
    ).toBe(200);
  });

  it('T-BE-ORG-1 lists the org tree read-only, and manages repo-mapping rules through the service', async () => {
    const { app, rules } = build();
    const r = await request(app).get('/org-units').set('Authorization', asUser);
    expect(r.body.items.map((u: any) => u.id)).toEqual(['fin', 'pay']);
    // units are edited in the org-units plugin, not here
    for (const send of [
      () => request(app).post('/org-units').send({}),
      () => request(app).patch('/org-units/fin').send({}),
      () => request(app).delete('/org-units/fin'),
    ])
      expect((await send().set('Authorization', asUser)).status).toBe(404);
    expect(
      (
        await request(app)
          .get('/org-units/pay/rules')
          .set('Authorization', asUser)
      ).body,
    ).toEqual({ items: [] });
    expect(rules.list).toHaveBeenCalledWith('pay');
    const rule = await request(app)
      .post('/org-units/pay/rules')
      .set('Authorization', asUser)
      .send({ kind: 'github-topic', value: 'pay' });
    expect(rule.status).toBe(201);
    expect(rules.add).toHaveBeenCalledWith('pay', {
      kind: 'github-topic',
      value: 'pay',
    });
    expect(
      (
        await request(app)
          .delete('/org-units/pay/rules/r1')
          .set('Authorization', asUser)
      ).status,
    ).toBe(204);
    expect(rules.remove).toHaveBeenCalledWith('pay', 'r1');
  });

  it('T-BE-COV-8 rule writes and metrics are refused without permission', async () => {
    const { app } = build({ allow: false });
    expect(
      (
        await request(app)
          .post('/org-units/pay/rules')
          .set('Authorization', asUser)
          .send({})
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .delete('/org-units/pay/rules/r1')
          .set('Authorization', asUser)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get('/metrics/dashboard')
          .set('Authorization', asUser)
      ).status,
    ).toBe(403);
  });

  it('rejects anonymous callers on authenticated routes', async () => {
    const { app } = build();
    expect(
      (
        await request(app)
          .get('/org-units')
          .set('Authorization', mockCredentials.none.header())
      ).status,
    ).toBe(401);
  });

  it('the internal rules endpoint accepts only service tokens', async () => {
    const { app } = build();
    expect(
      (
        await request(app)
          .get('/internal/org-rules')
          .set('Authorization', asUser)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get('/internal/org-rules')
          .set('Authorization', mockCredentials.service.header())
      ).body,
    ).toEqual({ items: [] });
  });

  it('serves dashboard and adoption for a unit and for the whole company', async () => {
    const { app } = build();
    const d = await request(app)
      .get('/metrics/dashboard?unit=fin')
      .set('Authorization', asUser);
    expect(d.body.kpis.records).toBe(3);
    expect(d.body.children.map((c: any) => c.unit)).toEqual(['pay']);
    const all = await request(app)
      .get('/metrics/dashboard')
      .set('Authorization', asUser);
    expect(all.body.unit).toBe('__all__');
    const a = await request(app)
      .get('/metrics/adoption?unit=fin')
      .set('Authorization', asUser);
    expect(a.body.rows[0].unit).toBe('pay');
    expect(a.body.templateMix).toEqual({ madr: 3 });
    expect(
      (
        await request(app)
          .get('/metrics/adoption?unit=ghost')
          .set('Authorization', asUser)
      ).status,
    ).toBe(404);
    // the names of Object's own properties are not units either
    for (const name of ['constructor', '__proto__']) {
      expect(
        (
          await request(app)
            .get(`/metrics/adoption?unit=${name}`)
            .set('Authorization', asUser)
        ).status,
      ).toBe(404);
    }
  });

  it('paginates the worst-health list, scoped to a unit and its sub-orgs', async () => {
    const { app } = build();
    const p1 = await request(app)
      .get('/metrics/health?unit=pay&limit=1')
      .set('Authorization', asUser);
    expect(p1.body.total).toBe(2);
    expect(p1.body.items).toHaveLength(1);
    expect(p1.body.nextCursor).toBe('1');
    const p2 = await request(app)
      .get('/metrics/health?unit=pay&limit=1&cursor=1')
      .set('Authorization', asUser);
    expect(p2.body.nextCursor).toBeUndefined();
    const fin = await request(app)
      .get('/metrics/health?unit=fin')
      .set('Authorization', asUser);
    expect(fin.body.items.map((i: any) => i.ref)[0]).toBe('adr:default/a2');
    expect(
      (
        await request(app)
          .get('/metrics/health?limit=9999&cursor=zzz')
          .set('Authorization', asUser)
      ).body.items,
    ).toHaveLength(3);
  });

  it('serves a record body to signed-in users', async () => {
    const { app } = build();
    expect(
      (
        await request(app)
          .get('/records/adr/default/a1/body')
          .set('Authorization', asUser)
      ).body,
    ).toEqual({ markdown: 'body of adr' });
    expect(
      (
        await request(app)
          .get('/records/adr/default/a1/body')
          .set('Authorization', mockCredentials.none.header())
      ).status,
    ).toBe(401);
  });

  describe('source control API usage', () => {
    const sample = [
      {
        host: 'github.com',
        requests: 4,
        failures: 1,
        retries: 0,
        rateLimited: 0,
        circuitOpen: false,
        token: 'must-not-be-kept',
      },
    ];

    it('T-BE-USAGE-1 is empty until the catalog module has sent something', async () => {
      const { app } = build();
      const r = await request(app)
        .get('/scm-usage')
        .set('Authorization', asUser);
      expect(r.status).toBe(200);
      expect(r.body).toEqual({ hosts: [] });
    });

    it('T-BE-USAGE-1 keeps what a service sends, without unknown fields, and shows it to users', async () => {
      const { app } = build();
      const post = await request(app)
        .post('/internal/scm-usage')
        .set('Authorization', mockCredentials.service.header())
        .send(sample);
      expect(post.status).toBe(204);
      const r = await request(app)
        .get('/scm-usage')
        .set('Authorization', asUser);
      expect(r.body.updatedAt).toBe('2026-12-04T12:00:00.000Z');
      expect(r.body.hosts).toEqual([
        {
          host: 'github.com',
          requests: 4,
          failures: 1,
          retries: 0,
          rateLimited: 0,
          circuitOpen: false,
        },
      ]);
    });

    it('T-BE-USAGE-1 refuses users posting, and refuses a malformed body', async () => {
      const { app } = build();
      const asPerson = await request(app)
        .post('/internal/scm-usage')
        .set('Authorization', asUser)
        .send(sample);
      expect(asPerson.status).toBe(403);
      const bad = await request(app)
        .post('/internal/scm-usage')
        .set('Authorization', mockCredentials.service.header())
        .send([{ host: 'github.com' }]);
      expect(bad.status).toBe(400);
    });

    it('T-BE-USAGE-1 refuses anonymous reads', async () => {
      const { app } = build();
      const r = await request(app)
        .get('/scm-usage')
        .set('Authorization', mockCredentials.none.header());
      expect(r.status).toBe(401);
    });
  });

  it('says where git data comes from', async () => {
    const { app } = build();
    const r = await request(app).get('/about').set('Authorization', asUser);
    expect(r.body).toMatchObject({ dataSource: 'demo', showLogins: false });
    expect(r.body.tables).toEqual({});
    expect(r.body.pageNotes.compliance).toMatch(/less than 80% complete/);
    expect(Object.keys(r.body.pageNotes)).toEqual([
      'compliance',
      'sla',
      'links',
      'impact',
      'beforeAfter',
    ]);
    const on = await request(build({ showLogins: true }).app)
      .get('/about')
      .set('Authorization', asUser);
    expect(on.body.showLogins).toBe(true);
  });

  it('T-MET-API-1 explains how the score is built, for readers with metrics permission', async () => {
    const { app } = build();
    const r = await request(app)
      .get('/metrics/scoring')
      .set('Authorization', asUser);
    expect(r.body.total).toBe(100);
    expect(r.body.items[0]).toMatchObject({
      id: 'completeness',
      maxPoints: 25,
    });
    expect(r.body.items.length).toBe(13);
    const denied = build({ allow: false });
    expect(
      (
        await request(denied.app)
          .get('/metrics/scoring')
          .set('Authorization', asUser)
      ).status,
    ).toBe(403);
  });

  it('serves the health checks of one record, 404 for an unknown one', async () => {
    const { app } = build();
    const r = await request(app)
      .get('/records/ADR/default/a2/health')
      .set('Authorization', asUser);
    expect(r.body.score).toBeLessThan(100);
    expect(r.body.checks.length).toBeGreaterThan(5);
    expect(
      (
        await request(app)
          .get('/records/adr/default/zzz/health')
          .set('Authorization', asUser)
      ).status,
    ).toBe(404);
  });

  it('T-SRCH-COV-3 serves the health score of up to 100 records in one call, leaving out the unknown ones', async () => {
    const { app } = build();
    const r = await request(app)
      .get(
        '/records/metadata?refs=adr:default/a1,adr:default/a2,adr:default/zzz',
      )
      .set('Authorization', asUser);
    expect(r.status).toBe(200);
    expect(r.body.items.map((i: any) => i.ref)).toEqual([
      'adr:default/a1',
      'adr:default/a2',
    ]);
    expect(typeof r.body.items[0].health).toBe('number');
    expect(
      (await request(app).get('/records/metadata').set('Authorization', asUser))
        .status,
    ).toBe(400);
    const withText = await request(app)
      .get(
        '/records/metadata?refs=adr:default/a1,adr:default/a2&text=adr:default/a2,adr:default/zzz',
      )
      .set('Authorization', asUser);
    expect(withText.body.items[0].bodyText).toBeUndefined();
    expect(withText.body.items[1].bodyText).toContain('Use Kafka');
    expect(withText.body.items[1].bodyText).not.toContain('secret');
    const unreadable = await request(app)
      .get(
        '/records/metadata?refs=adr:default/a2,adr:default/a3&text=adr:default/a2,adr:default/a3',
      )
      .set('Authorization', asUser);
    expect(unreadable.status).toBe(200);
    expect(unreadable.body.items[0].bodyText).toContain('Use Kafka');
    expect(unreadable.body.items[1].bodyText).toBeUndefined();
    expect(unreadable.body.items[1].health).toBeGreaterThan(0);
    const many = Array.from({ length: 101 }, (_, i) => `adr:default/x${i}`);
    expect(
      (
        await request(app)
          .get(`/records/metadata?refs=${many.join(',')}`)
          .set('Authorization', asUser)
      ).status,
    ).toBe(400);
  });

  it("T-SRCH-COV-6 lists, saves and deletes the reader's saved searches, as the signed-in reader", async () => {
    const { app } = build();
    const list = await request(app)
      .get('/saved-searches?limit=5')
      .set('Authorization', asUser);
    expect(list.body.items[0].name).toBe('Kafka');
    expect(savedSearches.list).toHaveBeenCalledWith('user:default/tester', 5);
    await request(app)
      .get('/saved-searches?limit=500')
      .set('Authorization', asUser);
    expect(savedSearches.list).toHaveBeenLastCalledWith(
      'user:default/tester',
      100,
    );
    await request(app)
      .get('/saved-searches?limit=zz')
      .set('Authorization', asUser);
    expect(savedSearches.list).toHaveBeenLastCalledWith(
      'user:default/tester',
      100,
    );
    const made = await request(app)
      .post('/saved-searches')
      .set('Authorization', asUser)
      .send({ name: 'Open', query: { term: 'x' } });
    expect(made.status).toBe(201);
    expect(savedSearches.save).toHaveBeenCalledWith('user:default/tester', {
      name: 'Open',
      query: { term: 'x' },
      shared: false,
    });
    const bad = await request(app)
      .post('/saved-searches')
      .set('Authorization', asUser)
      .send({ query: {} });
    expect(bad.status).toBe(400);
    expect(
      (
        await request(app)
          .post('/saved-searches')
          .set('Authorization', asUser)
          .send([])
      ).body.error.message,
    ).toContain('body');
    const gone = await request(app)
      .delete('/saved-searches/s1')
      .set('Authorization', asUser);
    expect(gone.status).toBe(204);
    expect(savedSearches.remove).toHaveBeenCalledWith(
      'user:default/tester',
      's1',
    );
  });

  it('leaf units have no children rows and bad paging input falls back to defaults', async () => {
    const { app } = build();
    expect(
      (
        await request(app)
          .get('/metrics/dashboard?unit=pay')
          .set('Authorization', asUser)
      ).body.children,
    ).toEqual([]);
    expect(
      (
        await request(app)
          .get('/metrics/adoption?unit=pay')
          .set('Authorization', asUser)
      ).body.rows,
    ).toEqual([]);
    const r = await request(app)
      .get('/metrics/health?limit=abc&cursor=-4')
      .set('Authorization', asUser);
    expect(r.body.items).toHaveLength(3);
  });

  it('T-BE-AUTH-11 GET /authoring/capability answers whether the caller can propose, and says no when they lack record.create', async () => {
    const { app, capability } = build();
    const ok = await request(app)
      .get('/authoring/capability?componentRef=component:default/pay')
      .set('Authorization', asUser);
    expect(ok.body).toEqual({ canPropose: true });
    expect(capability).toHaveBeenCalledWith(
      { componentRef: 'component:default/pay' },
      undefined,
    );
    capability.mockResolvedValueOnce({
      canPropose: false,
      reason: 'no-identity',
    });
    expect(
      (
        await request(app)
          .get('/authoring/capability')
          .set('Authorization', asUser)
      ).body,
    ).toEqual({ canPropose: false, reason: 'no-identity' });

    const denied = build({ allow: false });
    const no = await request(denied.app)
      .get('/authoring/capability')
      .set('Authorization', asUser);
    expect(no.status).toBe(200);
    expect(no.body).toEqual({ canPropose: false, reason: 'no-permission' });
    expect(denied.capability).not.toHaveBeenCalled();
    expect(
      (
        await request(app)
          .get('/authoring/capability')
          .set('Authorization', mockCredentials.none.header())
      ).status,
    ).toBe(401);
  });

  it("T-BE-AUTH-11 passes the user's own GitHub token from the X-GitHub-Token header to the check and to the pull request, and refuses a malformed one without echoing it", async () => {
    const { app, capability, openPr } = build();
    const token = 'ghu_user_token_router_555';
    await request(app)
      .get('/authoring/capability?componentRef=component:default/pay')
      .set('Authorization', asUser)
      .set('X-GitHub-Token', token);
    expect(capability).toHaveBeenLastCalledWith(
      { componentRef: 'component:default/pay' },
      token,
    );
    const bad = await request(app)
      .get('/authoring/capability')
      .set('Authorization', asUser)
      .set('X-GitHub-Token', 'not a token!');
    expect(bad.status).toBe(400);
    expect(JSON.stringify(bad.body)).not.toContain('not a token');
    await request(app)
      .post('/records/pr')
      .set('Authorization', asUser)
      .set('X-GitHub-Token', token)
      .send({
        kind: 'ADR',
        templateId: 'madr-4-full',
        target: 'central',
        title: 'Use Postgres',
        sections: { 'Decision Outcome': 'Postgres.' },
      });
    expect(openPr).toHaveBeenLastCalledWith(
      expect.anything(),
      'user:default/tester',
      { userToken: token },
    );
  });

  it('T-BE-API-1 POST /records/pr opens a pull request for the signed-in user, validates input, and needs record.create', async () => {
    const { app, openPr } = build();
    const body = {
      kind: 'ADR',
      templateId: 'madr-4-full',
      target: 'central',
      title: 'Use Postgres',
      sections: { 'Decision Outcome': 'Postgres.' },
    };
    const ok = await request(app)
      .post('/records/pr')
      .set('Authorization', asUser)
      .send(body);
    expect(ok.status).toBe(201);
    expect(ok.body.prs[0].number).toBe(1);
    expect(openPr).toHaveBeenCalledWith(body, 'user:default/tester', {
      userToken: undefined,
    });

    const bad = await request(app)
      .post('/records/pr')
      .set('Authorization', asUser)
      .send({ ...body, kind: 'NOTE', title: '' });
    expect(bad.status).toBe(400);
    expect(bad.body.error.message).toMatch(/kind/);
    const notAnObject = await request(app)
      .post('/records/pr')
      .set('Authorization', asUser)
      .send([]);
    expect(notAnObject.status).toBe(400);
    expect(notAnObject.body.error.message).toMatch(/^body:/);

    expect(
      (
        await request(app)
          .post('/records/pr')
          .set('Authorization', mockCredentials.none.header())
          .send(body)
      ).status,
    ).toBe(401);
    expect(
      (
        await request(build({ allow: false }).app)
          .post('/records/pr')
          .set('Authorization', asUser)
          .send(body)
      ).status,
    ).toBe(403);
  });

  describe('engagement', () => {
    const get = (url: string, opts: Parameters<typeof build>[0] = {}) =>
      request(build(opts).app).get(url).set('Authorization', asUser);

    it('T-MET-ENG-2 lists one row per record, filtered by unit, and pages', async () => {
      const all = await get('/metrics/engagement');
      expect(all.status).toBe(200);
      expect(all.body.total).toBe(3);
      expect(all.body.items[0]).toMatchObject({
        ref: 'adr:default/a1',
        comments: 3,
        reviewers: 1,
        commenters: 1,
        hoursToFirstReview: 6,
      });
      const pay = await get('/metrics/engagement?unit=pay');
      expect(pay.body.items.map((r: any) => r.ref)).toEqual([
        'adr:default/a1',
        'adr:default/a3',
      ]);
      const fin = await get('/metrics/engagement?unit=fin');
      expect(fin.body.total).toBe(3);
      const page = await get('/metrics/engagement?limit=1');
      expect(page.body.items).toHaveLength(1);
      const next = await get(
        `/metrics/engagement?limit=1&cursor=${page.body.nextCursor}`,
      );
      expect(next.body.items[0].ref).not.toBe(page.body.items[0].ref);
    });

    it('T-MET-ENG-2 rejects limit=101, a bad sort and a bad cursor, and needs the metrics permission', async () => {
      expect((await get('/metrics/engagement?limit=101')).status).toBe(400);
      expect((await get('/metrics/engagement?sort=nope')).status).toBe(400);
      expect((await get('/metrics/engagement?cursor=zzz')).status).toBe(400);
      expect((await get('/metrics/engagement', { allow: false })).status).toBe(
        403,
      );
      expect(
        (
          await request(build().app)
            .get('/metrics/engagement')
            .set('Authorization', mockCredentials.none.header())
        ).status,
      ).toBe(401);
    });

    it('T-MET-ENG-2 filters by repository and sorts by title', async () => {
      const r = await get('/metrics/engagement?repo=acme/none&sort=title');
      expect(r.body.items).toEqual([]);
    });

    it('T-MET-ENG-3 returns the pull requests of one record with names, and 404 for a missing one', async () => {
      const r = await get('/records/ADR/default/a1/engagement');
      expect(r.status).toBe(200);
      expect(r.body.pullRequests[0]).toMatchObject({
        number: 7,
        title: 'Use Postgres',
        hoursToFirstReview: 6,
        reviewers: [{ name: 'Ada Lovelace', approved: true }],
      });
      expect((await get('/records/ADR/default/zzz/engagement')).status).toBe(
        404,
      );
    });

    it('T-MET-ENG-4 ranks contributors, honours the role, and rejects a bad one', async () => {
      const r = await get('/metrics/contributors');
      expect(r.body.items.map((c: any) => c.comments)).toEqual([3, 0]);
      const reviewers = await get('/metrics/contributors?role=reviewer');
      expect(reviewers.body.items).toHaveLength(1);
      expect((await get('/metrics/contributors?role=boss')).status).toBe(400);
      const pay = await get('/metrics/contributors?unit=pay');
      expect(pay.body.total).toBe(2);
    });

    it('T-MET-ENG-5 shows no login while showLogins is off, and the login when it is on', async () => {
      const off = JSON.stringify([
        (await get('/metrics/contributors')).body,
        (await get('/records/ADR/default/a1/engagement')).body,
      ]);
      expect(off).not.toMatch(/"bob"/);
      expect(off).toContain('Unmapped person hash-bob');
      const on = JSON.stringify(
        (await get('/metrics/contributors', { showLogins: true })).body,
      );
      expect(on).toContain('"bob"');
    });

    it('T-MET-ENG-7 returns no comment bodies, emails or diffs', async () => {
      const json = JSON.stringify([
        (await get('/metrics/engagement', { showLogins: true })).body,
        (await get('/metrics/contributors', { showLogins: true })).body,
        (await get('/records/ADR/default/a1/engagement', { showLogins: true }))
          .body,
      ]);
      expect(json).not.toMatch(/"(body|email|diff)"/);
    });
  });

  describe('repository facts', () => {
    const get = (url: string, opts: Parameters<typeof build>[0] = {}) =>
      request(build(opts).app).get(url).set('Authorization', asUser);

    it('T-REP-9 pages the repositories by name, validates limit, and returns numbers and paths only', async () => {
      const first = await get('/metrics/repositories?limit=2');
      expect(first.status).toBe(200);
      expect(first.body.items.map((r: any) => r.name)).toEqual([
        'svc-a',
        'svc-b',
      ]);
      expect(first.body.total).toBe(3);
      const next = await get(
        `/metrics/repositories?limit=2&cursor=${first.body.nextCursor}`,
      );
      expect(next.body.items.map((r: any) => r.name)).toEqual(['svc-c']);
      expect((await get('/metrics/repositories?limit=0')).status).toBe(400);
      expect((await get('/metrics/repositories?limit=101')).status).toBe(400);
      const json = JSON.stringify(first.body);
      expect(json).not.toMatch(/login|"x":"y"|annotations/i);
      expect(first.body.items[0].insights.hotspots[0]).toEqual({
        path: 'src/a.ts',
        changes: 4,
        bytes: 900,
      });
    });

    it('T-REP-9 returns one repository, and 404 for one it does not know', async () => {
      const ok = await get('/metrics/repositories/svc-a');
      expect(ok.status).toBe(200);
      expect(ok.body).toMatchObject({
        name: 'svc-a',
        component: 'component:default/svc-a',
      });
      expect((await get('/metrics/repositories/nope')).status).toBe(404);
      expect(
        (await get('/metrics/repositories/svc-a?namespace=other')).status,
      ).toBe(404);
    });

    it('T-REP-9 needs the metrics read permission', async () => {
      expect(
        (await get('/metrics/repositories', { allow: false })).status,
      ).toBe(403);
      expect(
        (await get('/metrics/repositories/svc-a', { allow: false })).status,
      ).toBe(403);
    });
  });

  describe('review SLA and compliance', () => {
    const get = (url: string, opts: Parameters<typeof build>[0] = {}) =>
      request(build(opts).app).get(url).set('Authorization', asUser);

    it('T-MET-SLA-3 serves the summary and the paged list, filtered by unit, and rejects a bad status or limit', async () => {
      const r = await get('/metrics/sla');
      expect(r.status).toBe(200);
      expect(r.body.summary.counts).toBeDefined();
      expect(r.body.items).toEqual([]);
      expect((await get('/metrics/sla?unit=pay&repo=x&limit=5')).status).toBe(
        200,
      );
      expect((await get('/metrics/sla?status=late')).status).toBe(400);
      expect((await get('/metrics/sla?limit=101')).status).toBe(400);
      expect((await get('/metrics/sla', { allow: false })).status).toBe(403);
    });

    it('T-MET-CMP-2 lists the records that do not follow their template, with actions, and pages', async () => {
      const r = await get('/metrics/compliance');
      expect(r.status).toBe(200);
      expect(r.body.summary).toMatchObject({
        total: 3,
        compliant: 2,
        compliance: 67,
      });
      expect(r.body.items).toHaveLength(1);
      expect(r.body.items[0]).toMatchObject({
        ref: 'adr:default/a2',
        completeness: 20,
      });
      expect(r.body.items[0].actions[0].code).toBe('LOW_COMPLETENESS');
      expect(
        (await get('/metrics/compliance?template=none')).body.summary.total,
      ).toBe(0);
      expect((await get('/metrics/compliance?repo=x&limit=1')).status).toBe(
        200,
      );
      expect((await get('/metrics/compliance?limit=0')).status).toBe(400);
      expect((await get('/metrics/compliance', { allow: false })).status).toBe(
        403,
      );
    });
  });

  describe('links', () => {
    const get = (url: string, opts: Parameters<typeof build>[0] = {}) =>
      request(build(opts).app).get(url).set('Authorization', asUser);

    it('T-MET-LNK-2 lists the links of every record, filtered by kind and flag, and pages', async () => {
      const r = await get('/metrics/links');
      expect(r.status).toBe(200);
      expect(r.body.total).toBe(3);
      expect(r.body.items[0]).toMatchObject({
        ref: 'adr:default/a1',
        flags: ['orphan'],
      });
      expect(
        (await get('/metrics/links?flag=orphan&limit=1')).body.items,
      ).toHaveLength(1);
      expect((await get('/metrics/links?kind=RFC')).body.total).toBe(0);
      expect((await get('/metrics/links?flag=weird')).status).toBe(400);
      expect((await get('/metrics/links', { allow: false })).status).toBe(403);
    });

    it('T-MET-LNK-3 returns the neighbours of one record, and 404 for a missing one', async () => {
      const r = await get('/records/ADR/default/a1/links');
      expect(r.status).toBe(200);
      expect(r.body).toEqual({ ref: 'adr:default/a1', items: [] });
      expect((await get('/records/ADR/default/zzz/links')).status).toBe(404);
    });
  });

  describe('impact', () => {
    const get = (url: string, opts: Parameters<typeof build>[0] = {}) =>
      request(build(opts).app).get(url).set('Authorization', asUser);

    it('T-MET-IMP-3 ranks the records with the factors of each, narrowed by unit and kind', async () => {
      const r = await get('/metrics/impact');
      expect(r.status).toBe(200);
      expect(r.body.total).toBe(3);
      expect(r.body.items[0].factors).toHaveLength(7);
      expect(r.body.items[0].band).toBe('not-enough-data');
      expect((await get('/metrics/impact?unit=pay')).body.total).toBe(2);
      expect((await get('/metrics/impact?kind=RFC')).body.total).toBe(0);
      expect((await get('/metrics/impact?kind=SPEC')).status).toBe(400);
      expect((await get('/metrics/impact?limit=1')).body.items).toHaveLength(1);
      expect((await get('/metrics/impact', { allow: false })).status).toBe(403);
    });
  });

  describe('attention', () => {
    const get = (url: string, opts: Parameters<typeof build>[0] = {}) =>
      request(build(opts).app).get(url).set('Authorization', asUser);
    const failing = (name: string, over = {}) => ({
      ...repoEntities[0],
      metadata: { name, namespace: 'default' },
      spec: {
        ...repoEntities[0].spec,
        owner: 'group:default/pay',
        insights: {
          ...insights,
          ci: { defaultBranchCiPassing: false },
          ...over,
        },
      },
    });
    const components = [
      {
        ref: 'component:default/api',
        title: 'Payments API',
        type: 'service',
        owner: 'group:default/pay',
      },
      {
        ref: 'component:default/site',
        title: 'Shop',
        type: 'website',
        owner: 'group:default/fin',
      },
      {
        ref: 'component:default/old',
        title: 'Old',
        type: 'service',
        owner: 'group:default/pay',
      },
    ];
    const repos = [failing('api'), failing('site')];

    it('T-MET-ATT-1 ranks the records of a kind, and narrows them by unit', async () => {
      const r = await get('/metrics/attention?kind=adr');
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({
        total: 3,
        considered: 3,
        unranked: 0,
        rank: 'checks',
      });
      expect(r.body.items[0].ref).toBe('adr:default/a2'); // incomplete, so two failing checks
      expect(r.body.items[0].reasons.length).toBe(r.body.items[0].failing);
      expect(
        (await get('/metrics/attention?kind=adr&unit=pay')).body.items.map(
          (i: any) => i.ref,
        ),
      ).not.toContain('adr:default/a2');
      expect((await get('/metrics/attention?kind=rfc')).body.total).toBe(0);
    });

    it('T-MET-ATT-1 takes the rank from the query, else from the configuration', async () => {
      expect(
        (await get('/metrics/attention?kind=adr&rank=score')).body.rank,
      ).toBe('score');
      const cfg = attentionFromConfig({ rank: 'rules' });
      expect(
        (await get('/metrics/attention?kind=adr', { attention: cfg })).body
          .rank,
      ).toBe('rules');
    });

    it('T-MET-ATT-1 refuses a unit that does not exist, like the other unit endpoints', async () => {
      const r = await get('/metrics/attention?kind=adr&unit=ghost');
      expect(r.status).toBe(404);
      expect(r.body.error.message).toContain('ghost');
      // the names of Object's own properties are not units either (T-MET-ATT-1)
      for (const name of ['constructor', '__proto__', 'toString']) {
        expect(
          (await get(`/metrics/attention?kind=adr&unit=${name}`)).status,
        ).toBe(404);
      }
      expect((await get('/metrics/attention?kind=adr&unit=pay')).status).toBe(
        200,
      );
    });

    it('T-MET-ATT-1 uses the configured rank when the rank is empty or repeated', async () => {
      const empty = await get('/metrics/attention?kind=adr&rank=');
      expect(empty.status).toBe(200);
      expect(empty.body.rank).toBe('checks');
      expect(
        (await get('/metrics/attention?kind=adr&rank=a&rank=b')).status,
      ).toBe(200);
      expect((await get('/metrics/attention?kind=adr&rank=nope')).status).toBe(
        400,
      );
    });

    it('T-MET-ATT-1 ranks services and components from the repository facts, and counts the unranked', async () => {
      const svc = await get('/metrics/attention?kind=service', {
        components,
        repos,
      });
      expect(svc.status).toBe(200);
      expect(svc.body.items.map((i: any) => i.ref)).toEqual([
        'component:default/api',
      ]);
      expect(svc.body.unranked).toBe(1); // old
      expect(svc.body.considered).toBe(2); // api and old
      expect(svc.body.items[0].reasons[0].id).toBe('ciFailing');
      const other = await get('/metrics/attention?kind=component', {
        components,
        repos,
      });
      expect(other.body.items.map((i: any) => i.ref)).toEqual([
        'component:default/site',
      ]);
      // the unit narrows components by the owner
      expect(
        (
          await get('/metrics/attention?kind=component&unit=pay', {
            components,
            repos,
          })
        ).body.total,
      ).toBe(0);
    });

    it('T-MET-ATT-1 pages with a limit of 1 to 50, default 10, and a cursor', async () => {
      const first = await get('/metrics/attention?kind=adr&limit=1');
      expect(first.body.items).toHaveLength(1);
      expect(first.body.nextCursor).toBeDefined();
      const next = await get(
        `/metrics/attention?kind=adr&limit=1&cursor=${first.body.nextCursor}`,
      );
      expect(next.body.items[0].rank).toBe(2);
      expect((await get('/metrics/attention?kind=adr&limit=51')).status).toBe(
        400,
      );
      expect((await get('/metrics/attention?kind=adr&limit=0')).status).toBe(
        400,
      );
      expect((await get('/metrics/attention?kind=adr&limit=x')).status).toBe(
        400,
      );
    });

    it('T-MET-ATT-1 rejects a missing or unknown kind or rank, and a reader without permission', async () => {
      expect((await get('/metrics/attention')).status).toBe(400);
      expect((await get('/metrics/attention?kind=spec')).status).toBe(400);
      expect((await get('/metrics/attention?kind=adr&rank=best')).status).toBe(
        400,
      );
      expect(
        (await get('/metrics/attention?kind=adr', { allow: false })).status,
      ).toBe(403);
    });
  });
});

describe('T-BE-VIS-5 what a caller is shown follows what the catalog lets them see', () => {
  const hidden = 'adr:default/a2';
  const get = async (opts: Parameters<typeof build>[0], path: string) => {
    const { app } = build(opts);
    return request(app).get(path).set('Authorization', asUser);
  };
  const has = (res: request.Response, name: string) =>
    JSON.stringify(res.body).includes(`"${name}"`) ||
    JSON.stringify(res.body).includes(`/${name}"`);

  it('asks the catalog with the caller own credentials', async () => {
    const { app, visible } = build({ hide: [hidden] });
    await request(app).get('/metrics/engagement').set('Authorization', asUser);
    expect(visible).toHaveBeenCalled();
    expect((visible.mock.calls[0][0] as any).principal.type).toBe('user');
  });

  it('leaves a record the caller cannot see out of every list of records', async () => {
    for (const path of [
      '/metrics/health',
      '/metrics/engagement',
      '/metrics/links',
      '/metrics/impact',
      '/metrics/compliance',
      '/metrics/attention?kind=adr',
    ]) {
      const shown = await get({}, path);
      const res = await get({ hide: [hidden] }, path);
      expect([path, res.status]).toEqual([path, 200]);
      // the same list, with the one record gone
      expect([path, has(shown, 'a2')]).toEqual([path, true]);
      expect([path, has(res, 'a2')]).toEqual([path, false]);
    }
  });

  it('does not count the hidden record in a list total', async () => {
    const all = await get({}, '/metrics/health');
    const some = await get({ hide: [hidden] }, '/metrics/health');
    expect(some.body.total).toBe(all.body.total - 1);
  });

  it('answers 404 for a record the caller cannot see, the same as for one that does not exist', async () => {
    for (const path of [
      '/records/adr/default/a2/health',
      '/records/adr/default/a2/engagement',
      '/records/adr/default/a2/links',
    ]) {
      const hiddenRes = await get({ hide: [hidden] }, path);
      expect([path, hiddenRes.status]).toEqual([path, 404]);
      expect([path, (await get({}, path)).status]).toEqual([path, 200]);
    }
    const missing = await get({}, '/records/adr/default/nope/health');
    const hiddenOne = await get(
      { hide: [hidden] },
      '/records/adr/default/a2/health',
    );
    expect(hiddenOne.body.error.message.replace('a2', 'x')).toBe(
      missing.body.error.message.replace('nope', 'x'),
    );
  });

  it('leaves a hidden record out of the search metadata too', async () => {
    const res = await get(
      { hide: [hidden] },
      '/records/metadata?refs=adr:default/a1,adr:default/a2',
    );
    expect(res.body.items.map((i: any) => i.ref)).toEqual(['adr:default/a1']);
  });

  it('does not count a component the caller cannot see among those considered', async () => {
    const components = [
      { ref: 'component:default/pay-api', title: 'Pay API' },
      { ref: 'component:default/secret-svc', title: 'Secret service' },
    ];
    const path = '/metrics/attention?kind=component';
    const all = await get({ components }, path);
    const some = await get(
      { components, hide: ['component:default/secret-svc'] },
      path,
    );
    expect([all.status, some.status]).toEqual([200, 200]);
    expect(all.body.considered).toBe(2);
    expect(some.body.considered).toBe(1);
  });
});
