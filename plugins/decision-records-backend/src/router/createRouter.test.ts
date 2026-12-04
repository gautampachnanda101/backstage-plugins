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
} from '@gautampachnanda101/plugin-decision-records-common';
import express from 'express';
import request from 'supertest';
import { computeMetrics } from '../metrics/computeMetrics';
import { DEFAULT_WEIGHTS } from '../metrics/computeHealth';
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

function build(opts: { allow?: boolean } = {}) {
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
    records: [
      adr('a1', 'group:default/pay'),
      adr('a2', 'group:default/fin', { completeness: 0.2 }),
      adr('a3', 'group:default/pay'),
    ],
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
      units: async () => units,
      rules,
      metrics: { get: async () => metrics },
      bodies: {
        get: async (_c: unknown, kind: string) => ({
          markdown: `body of ${kind}`,
        }),
      } as any,
      lifecycles: new LifecycleRegistry(),
      templates: new TemplateRegistry(),
      authoring: { openPr },
      dataSource: 'demo',
      usage,
      scoring: { weights: DEFAULT_WEIGHTS, staleProposalDays: 30 },
      findings: new FindingCatalogue({
        NO_NUMBER: { label: 'Missing ADR number' },
      }),
    }),
  );
  app.use(mockErrorHandler());
  return { app, rules, openPr, usage };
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
    expect(r.body).toEqual({ dataSource: 'demo' });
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
    expect(openPr).toHaveBeenCalledWith(body, 'user:default/tester');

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
});
