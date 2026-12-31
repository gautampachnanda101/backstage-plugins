/*
 * Copyright 2026 The Backstage Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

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
import { BASE, PICTURE, shopFiles, entity } from './testFixtures';

const files: Record<string, { text?: string }> = shopFiles();

const reader = createServiceFactory({
  service: coreServices.urlReader,
  deps: {},
  factory: () => ({
    readUrl: async (url: string) => {
      if (!(url in files)) throw new NotFoundError('no file');
      return { buffer: async () => Buffer.from(files[url].text ?? '') };
    },
    readTree: async () => {
      throw new Error('unused');
    },
    search: async () => ({ files: [], etag: 'none' }),
  }),
});

const user = mockCredentials.user.header();

async function boot() {
  const { server } = await startTestBackend({
    features: [
      plugin,
      reader,
      mockServices.scheduler.factory({
        includeInitialDelayedTasksOnStartup: true,
      }),
      catalogServiceMock.factory({
        entities: [
          entity('shop'),
          entity('other', { 'topologue.dev/workspace': null }),
          {
            apiVersion: 'backstage.io/v1alpha1',
            kind: 'System',
            metadata: { name: 'payments', namespace: 'default' },
            spec: {},
          },
        ],
      }),
    ],
  });
  const get = (path: string) =>
    request(server).get(`/api/topologue${path}`).set('Authorization', user);
  return { get, server };
}

describe('topologue plugin', () => {
  it('T-TOPO-FILE-3 finds an entity export, serves it and its picture in words', async () => {
    const { get } = await boot();
    const summary = await get('/entities/default/component/shop');
    expect(summary.status).toBe(200);
    expect(summary.body).toMatchObject({
      state: 'ok',
      source: 'current',
      location: `${BASE}architecture/manifest.json`,
    });
    const picture = await get(
      '/entities/default/component/shop/files/container-shop.svg',
    )
      .buffer(true)
      .parse((res, done) => {
        let data = '';
        res.on('data', chunk => (data += chunk));
        res.on('end', () => done(null, data));
      });
    expect(picture.status).toBe(200);
    const svg = picture.body as string;
    expect(svg).toContain('data-path="shop.web"');
    expect(svg).not.toContain('script');
    expect(svg.length).toBeLessThan(PICTURE.length);
    const words = await get(
      '/entities/default/component/shop/text?file=container-shop.svg',
    );
    expect(words.body.elements.map((e: { path: string }) => e.path)).toEqual([
      'shop.web',
      'shop.db',
    ]);
  });

  it('T-TOPO-FILE-4 lists the entities that name a workspace, and hides what the catalog does not show', async () => {
    const { get, server } = await boot();
    const list = await get('/workspaces');
    expect(list.body.total).toBe(1);
    expect(list.body.items[0].entityRef).toBe('component:default/shop');
    expect((await get('/entities/default/component/nope')).status).toBe(404);
    const anonymous = await request(server)
      .get('/api/topologue/workspaces')
      .set('Authorization', mockCredentials.none.header());
    expect(anonymous.status).toBe(401);
  });

  it('T-TOPO-FIND-4 says no-uuid for an entity with no workspace uuid', async () => {
    const { get } = await boot();
    expect((await get('/entities/default/component/other')).body.state).toBe(
      'no-uuid',
    );
  });

  it('T-TOPO-CAT-9 draws a System of the catalog, with its text whether or not the library is installed', async () => {
    const { get } = await boot();
    const res = await get('/entities/default/system/payments/diagram');
    expect(res.status).toBe(200);
    expect(res.body.text).toContain('system system-payments');
    expect(['available', 'unavailable']).toContain(res.body.renderer);
    expect((await get('/entities/default/component/shop/diagram')).status).toBe(
      404,
    );
  });
});
