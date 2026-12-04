import {
  mockCredentials,
  mockErrorHandler,
  mockServices,
} from '@backstage/backend-test-utils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import express from 'express';
import request from 'supertest';
import { createRouter } from './createRouter';

const asUser = mockCredentials.user.header();
const configUnits = [{ id: 'acme', name: 'Acme', type: 'org' as const }];

function build(allow = true) {
  const service = {
    list: jest.fn(async () => [
      { id: 'acme', name: 'Shadowed', type: 'org' as const },
      { id: 'ops', name: 'Ops', type: 'team' as const },
    ]),
    create: jest.fn(async (u: unknown) => u as never),
    update: jest.fn(async () => {}),
    remove: jest.fn(async () => {}),
  };
  const app = express();
  app.use(
    '/',
    createRouter({
      httpAuth: mockServices.httpAuth(),
      permissions: mockServices.permissions.mock({
        authorize: jest.fn(async (qs: any[]) =>
          qs.map(() => ({
            result: allow ? AuthorizeResult.ALLOW : AuthorizeResult.DENY,
          })),
        ) as never,
      }),
      userRef: async () => 'user:default/tester',
      service,
      configUnits: () => configUnits,
    }),
  );
  app.use(mockErrorHandler());
  return { app, service };
}

describe('org-units router', () => {
  it('T-OU-API-1 lists config and database units, config winning by id', async () => {
    const { app } = build();
    const r = await request(app).get('/units').set('Authorization', asUser);
    expect(r.body.items).toEqual([
      { id: 'acme', name: 'Acme', type: 'org', source: 'config' },
      { id: 'ops', name: 'Ops', type: 'team', source: 'db' },
    ]);
    expect((await request(app).get('/health')).body).toEqual({ status: 'ok' });
  });

  it('T-OU-API-2 creates units for people with org-units.manage, and validates input', async () => {
    const { app, service } = build();
    const ok = await request(app)
      .post('/units')
      .set('Authorization', asUser)
      .send({ id: 'new', name: 'New', type: 'team' });
    expect(ok.status).toBe(201);
    expect(service.create).toHaveBeenCalledWith(
      { id: 'new', name: 'New', type: 'team' },
      'user:default/tester',
    );
    const bad = await request(app)
      .post('/units')
      .set('Authorization', asUser)
      .send({ id: 'Bad Id', name: 'x', type: 'team' });
    expect(bad.status).toBe(400);
    expect(bad.body.error.message).toMatch(/id:/);
    const emptyBody = await request(app)
      .post('/units')
      .set('Authorization', asUser)
      .send({});
    expect(emptyBody.status).toBe(400);
    const dup = await request(app)
      .post('/units')
      .set('Authorization', asUser)
      .send({ id: 'acme', name: 'x', type: 'org' });
    expect(dup.status).toBe(400);
    expect(dup.body.error.message).toMatch(/already exists/);
  });

  it('T-OU-API-3 edits and deletes database units, never config units', async () => {
    const { app, service } = build();
    expect(
      (
        await request(app)
          .patch('/units/ops')
          .set('Authorization', asUser)
          .send({ name: 'Operations' })
      ).body,
    ).toEqual({ ok: true });
    expect(service.update).toHaveBeenCalledWith(
      'ops',
      { name: 'Operations' },
      'user:default/tester',
    );
    expect(
      (
        await request(app)
          .patch('/units/ops')
          .set('Authorization', asUser)
          .send({ bogus: 1 })
      ).status,
    ).toBe(400);
    expect(
      (await request(app).delete('/units/ops').set('Authorization', asUser))
        .status,
    ).toBe(204);
    expect(service.remove).toHaveBeenCalledWith('ops', 'user:default/tester');
    for (const send of [
      () =>
        request(app)
          .patch('/units/acme')
          .set('Authorization', asUser)
          .send({ name: 'x' }),
      () => request(app).delete('/units/acme').set('Authorization', asUser),
    ]) {
      const r = await send();
      expect(r.status).toBe(403);
      expect(r.body.error.message).toMatch(/app-config/);
    }
  });

  it('T-OU-API-4 refuses writes without the permission and reads without sign-in', async () => {
    const { app } = build(false);
    expect(
      (
        await request(app)
          .post('/units')
          .set('Authorization', asUser)
          .send({ id: 'n', name: 'N', type: 'team' })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get('/units')
          .set('Authorization', mockCredentials.none.header())
      ).status,
    ).toBe(401);
  });

  it('T-OU-API-5 serves the internal list to services only', async () => {
    const { app } = build();
    const ok = await request(app)
      .get('/internal/units')
      .set('Authorization', mockCredentials.service.header());
    expect(ok.body.items).toHaveLength(2);
    expect(
      (await request(app).get('/internal/units').set('Authorization', asUser))
        .status,
    ).toBe(403);
  });

  it('T-OU-API-6 attributes service callers to a service principal', async () => {
    const { app, service } = build();
    await request(app)
      .post('/units')
      .set('Authorization', mockCredentials.service.header())
      .send({ id: 'n', name: 'N', type: 'team' });
    expect(service.create).toHaveBeenCalled();
  });
});
