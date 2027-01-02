import {
  mockCredentials,
  mockErrorHandler,
  mockServices,
} from '@backstage/backend-test-utils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import express from 'express';
import request from 'supertest';
import { publishRouter } from './publishRouter';

function build(allow = true) {
  const publishing = {
    targets: jest.fn(async () => ({ publishers: [], orgs: [] })),
    states: jest.fn(async () => []),
    publishRecord: jest.fn(async () => ({
      entityRef: 'adr:default/a',
      status: 'published' as const,
    })),
    publishMany: jest.fn(async () => ({ results: [] })),
  };
  const app = express();
  app.use(
    publishRouter({
      httpAuth: mockServices.httpAuth(),
      permissions: mockServices.permissions({
        result: allow ? AuthorizeResult.ALLOW : AuthorizeResult.DENY,
      }),
      publishing,
    }),
  );
  app.use(mockErrorHandler());
  return { app, publishing };
}

describe('publishRouter', () => {
  it('T-BE-PUB-5 needs record.publish to list targets or to publish', async () => {
    const { app, publishing } = build(false);
    await request(app).get('/publish/targets').expect(403);
    await request(app).post('/publish/confluence').send({}).expect(403);
    await request(app)
      .post('/records/adr/default/a/publish/confluence')
      .send({})
      .expect(403);
    expect(publishing.publishMany).not.toHaveBeenCalled();
    expect(publishing.publishRecord).not.toHaveBeenCalled();
  });

  it('lists targets and publishes one record or many, as the caller', async () => {
    const { app, publishing } = build();
    await request(app).get('/publish/targets').expect(200);
    await request(app)
      .post('/publish/confluence')
      .send({ orgs: [{ org: 'pay', space: 'PAY' }] })
      .expect(200, { results: [] });
    expect(publishing.publishMany).toHaveBeenCalledWith(
      expect.objectContaining({ principal: expect.anything() }),
      'confluence',
      { orgs: [{ org: 'pay', space: 'PAY' }] },
    );
    await request(app)
      .post('/records/ADR/default/a/publish/confluence')
      .send({ space: 'PAY' })
      .expect(200);
    expect(publishing.publishRecord).toHaveBeenCalledWith(
      expect.anything(),
      'confluence',
      'adr:default/a',
      { space: 'PAY' },
    );
    await request(app).post('/publish/confluence').expect(200);
  });

  it('T-BE-PUB-20 takes a short list of records, never an empty one, and not together with org units', async () => {
    const { app, publishing } = build();
    const send = (body: object) =>
      request(app).post('/publish/confluence').send(body);
    await send({ records: ['adr:default/a', 'rfc:default/b'] }).expect(200);
    expect(publishing.publishMany).toHaveBeenCalledWith(
      expect.anything(),
      'confluence',
      { records: ['adr:default/a', 'rfc:default/b'] },
    );
    publishing.publishMany.mockClear();
    await send({ records: [] }).expect(400);
    await send({ records: ['component:default/a'] }).expect(400);
    await send({
      records: Array.from({ length: 101 }, (_, i) => `adr:default/a${i}`),
    }).expect(400);
    await send({
      records: ['adr:default/a'],
      orgs: [{ org: 'pay' }],
    }).expect(400);
    expect(publishing.publishMany).not.toHaveBeenCalled();
  });

  it('answers where a record was published, to anyone signed in', async () => {
    const { app, publishing } = build(false);
    await request(app)
      .get('/records/rfc/default/a/publish')
      .set('Authorization', mockCredentials.user.header())
      .expect(200, []);
    expect(publishing.states).toHaveBeenCalledWith(
      expect.anything(),
      'rfc:default/a',
    );
  });

  it('refuses a kind that is not a record and a body it does not know', async () => {
    const { app } = build();
    await request(app).get('/records/component/default/a/publish').expect(400);
    await request(app)
      .post('/publish/confluence')
      .send({ spaces: ['A'] })
      .expect(400);
    await request(app)
      .post('/records/adr/default/a/publish/confluence')
      .send({ orgs: [] })
      .expect(400);
  });
});
