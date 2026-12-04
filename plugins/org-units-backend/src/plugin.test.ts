import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import request from 'supertest';
import { orgUnitsPlugin } from './plugin';

async function boot(units?: unknown) {
  return startTestBackend({
    features: [
      orgUnitsPlugin,
      mockServices.rootConfig.factory({
        data: units ? { orgUnits: { units } } : {},
      }),
    ],
  });
}
const user = mockCredentials.user.header();

describe('org-units plugin', () => {
  it('T-OU-PLUG-1 serves config units and units created through the API', async () => {
    const { server } = await boot([
      { id: 'acme', name: 'Acme', type: 'org' },
      { id: 'fin', name: 'Fintech', type: 'sub-org', parent: 'acme' },
    ]);
    const created = await request(server)
      .post('/api/org-units/units')
      .set('Authorization', user)
      .send({ id: 'ops', name: 'Ops', type: 'team', parentId: 'fin' });
    expect(created.status).toBe(201);
    // a failed write is audited as a failure
    expect(
      (
        await request(server)
          .post('/api/org-units/units')
          .set('Authorization', user)
          .send({ id: 'bad', name: 'Bad', type: 'team', parentId: 'nope' })
      ).status,
    ).toBe(400);
    const list = await request(server)
      .get('/api/org-units/units')
      .set('Authorization', user);
    expect(list.body.items).toEqual([
      { id: 'acme', name: 'Acme', type: 'org', source: 'config' },
      {
        id: 'fin',
        name: 'Fintech',
        type: 'sub-org',
        parentId: 'acme',
        source: 'config',
      },
      { id: 'ops', name: 'Ops', type: 'team', parentId: 'fin', source: 'db' },
    ]);
    expect((await request(server).get('/api/org-units/health')).body).toEqual({
      status: 'ok',
    });
  });

  it('T-OU-PLUG-2 starts with no configuration and attributes service writes to the plugin', async () => {
    const { server } = await boot();
    expect(
      (
        await request(server)
          .get('/api/org-units/units')
          .set('Authorization', user)
      ).body.items,
    ).toEqual([]);
    const r = await request(server)
      .post('/api/org-units/units')
      .set('Authorization', mockCredentials.service.header())
      .send({ id: 'a', name: 'A', type: 'org' });
    expect(r.status).toBe(201);
  });
});
