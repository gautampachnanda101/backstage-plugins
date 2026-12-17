import {
  coreServices,
  createServiceFactory,
} from '@backstage/backend-plugin-api';
import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import { NotFoundError } from '@backstage/errors';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import request from 'supertest';
import plugin from './index';
import { cbom, component } from './testEntities';

const files: Record<string, string> = {
  'local://acme/a/cbom.json': cbom('RSA-2048', 'AES-256', 'MD5'),
  'local://acme/c/cbom.json': 'nonsense',
};

const reader = createServiceFactory({
  service: coreServices.urlReader,
  deps: {},
  factory: () => ({
    readUrl: async (url: string) => {
      if (!(url in files)) throw new NotFoundError('no file');
      return { buffer: async () => Buffer.from(files[url]) };
    },
    readTree: async () => {
      throw new Error('unused');
    },
    search: async () => {
      throw new Error('unused');
    },
  }),
});

const entities = [
  component('a'),
  component('b'),
  component('c', { owner: 'group:default/checkout' }),
  // a component nobody owns still appears in the portfolio
  { ...component('d'), spec: { type: 'service' } },
];
const user = mockCredentials.user.header();

async function boot() {
  const { server } = await startTestBackend({
    features: [
      plugin,
      reader,
      // the first collection starts after a delay, which the test must not wait for
      mockServices.scheduler.factory({
        includeInitialDelayedTasksOnStartup: true,
      }),
      catalogServiceMock.factory({ entities }),
    ],
  });
  const get = (path: string) =>
    request(server).get(`/api/cbom${path}`).set('Authorization', user);
  return { get, server };
}

describe('cbom plugin', () => {
  it('T-CBOM-API-2 serves a component, its assets and the portfolio', async () => {
    const { get } = await boot();
    expect((await get('/statuses')).body.items[0].id).toBe('deprecated');
    expect((await get('/components/default/a')).body).toMatchObject({
      state: 'ok',
      total: 3,
      counts: { deprecated: 1, 'quantum-vulnerable': 1, acceptable: 1 },
    });
    const page = await get('/components/default/a/assets?limit=1');
    expect(page.body).toMatchObject({ total: 3, items: [{ name: 'MD5' }] });
    const id = page.body.items[0].id;
    expect((await get(`/components/default/a/assets/${id}`)).body.name).toBe(
      'MD5',
    );
    expect((await get('/components/default/a/assets/zzz')).status).toBe(404);
    expect((await get('/components/default/a/assets?limit=101')).status).toBe(
      400,
    );
    const portfolio = await get('/portfolio');
    expect(portfolio.body.owners).toEqual([
      {
        owner: 'group:default/checkout',
        components: 1,
        unreadable: 1,
        total: 0,
        counts: {},
        flagged: 0,
        decided: 0,
      },
      {
        owner: 'group:default/payments',
        components: 2,
        unreadable: 1,
        total: 3,
        counts: { deprecated: 1, 'quantum-vulnerable': 1, acceptable: 1 },
        flagged: 2,
        decided: 0,
      },
      {
        owner: 'unowned',
        components: 1,
        unreadable: 1,
        total: 0,
        counts: {},
        flagged: 0,
        decided: 0,
      },
    ]);
    const owned = await get(
      '/portfolio/components?owner=group:default/payments&limit=1&offset=1',
    );
    expect(owned.body).toMatchObject({
      total: 2,
      items: [{ entityRef: 'component:default/b', state: 'missing' }],
    });
    expect((await get('/portfolio/components')).status).toBe(400);
  });

  it('T-CBOM-API-1 needs a signed-in user and hides what the catalog does not show', async () => {
    const { get, server } = await boot();
    expect((await get('/components/default/nope')).status).toBe(404);
    expect((await get('/components/default/nope/assets')).status).toBe(404);
    const anonymous = await request(server)
      .get('/api/cbom/portfolio')
      .set('Authorization', mockCredentials.none.header());
    expect(anonymous.status).toBe(401);
  });
});
