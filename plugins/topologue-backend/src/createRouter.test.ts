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

import { mockCredentials, mockServices } from '@backstage/backend-test-utils';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { MiddlewareFactory } from '@backstage/backend-defaults/rootHttpRouter';
import express from 'express';
import request from 'supertest';
import {
  createRouter,
  type RouterDiagrams,
  type RouterService,
} from './createRouter';
import { UUID, entity } from './testFixtures';

const ok = {
  ok: true,
  body: Buffer.from('<svg/>'),
  contentType: 'image/svg+xml',
  disposition: 'inline',
};

function app(
  service: Partial<RouterService>,
  entities = [entity(), entity('other')],
  diagrams: Partial<RouterDiagrams> = {},
) {
  const base = express().use(
    createRouter({
      httpAuth: mockServices.httpAuth({
        defaultCredentials: mockCredentials.none(),
      }),
      catalog: catalogServiceMock({ entities }),
      service: service as RouterService,
      diagrams: diagrams as RouterDiagrams,
    }),
  );
  return base.use(
    MiddlewareFactory.create({
      config: mockServices.rootConfig(),
      logger: mockServices.rootLogger(),
    }).error(),
  );
}
const user = mockCredentials.user.header();
const get = (a: express.Express, path: string) =>
  request(a).get(path).set('Authorization', user);

describe('createRouter', () => {
  it('T-TOPO-FILE-4 answers for an entity the caller can read, and 404 for one that does not exist or cannot be read', async () => {
    const summary = jest.fn(
      async () =>
        ({ entityRef: 'component:default/shop', state: 'ok' } as never),
    );
    const a = app({ summary });
    expect((await get(a, '/entities/default/component/shop')).body.state).toBe(
      'ok',
    );
    expect((await get(a, '/entities/default/component/nobody')).status).toBe(
      404,
    );
    expect(summary).toHaveBeenCalledTimes(1);
  });

  it('T-TOPO-FILE-4 needs a signed-in user', async () => {
    const res = await request(app({ summary: jest.fn() })).get(
      '/entities/default/component/shop',
    );
    expect(res.status).toBe(401);
  });

  it('T-TOPO-FILE-4 lists a page of the catalog entities that name a workspace, with the total', async () => {
    const withUuid = entity('a');
    const without = entity('b', { 'topologue.dev/workspace': null });
    const summaries = jest.fn(
      async (es: Array<{ metadata: { name: string } }>) =>
        es.map(e => ({ entityRef: e.metadata.name })),
    );
    const a = app({ summaries: summaries as never }, [
      withUuid,
      without,
      entity('c'),
    ]);
    const res = await get(a, '/workspaces?offset=1&limit=1');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ total: 2, offset: 1, limit: 1 });
    expect(res.body.items).toEqual([{ entityRef: 'c' }]);
    expect((await get(a, '/workspaces?limit=101')).status).toBe(400);
    expect((await get(a, '/workspaces?offset=-1')).status).toBe(400);
  });

  it('T-TOPO-LINK-5 lists only the kinds that have an Architecture tab, so no link leads to a missing tab', async () => {
    const summaries = jest.fn(
      async (es: Array<{ metadata: { name: string } }>) =>
        es.map(e => ({ entityRef: e.metadata.name })),
    );
    const resource = { ...entity('db'), kind: 'Resource' };
    const a = app({ summaries: summaries as never }, [entity('shop'), resource]);
    const res = await get(a, '/workspaces');
    expect(res.body.total).toBe(1);
    expect(res.body.items).toEqual([{ entityRef: 'shop' }]);
  });

  it('T-TOPO-FILE-3 serves a file with headers that stop a browser running it', async () => {
    const picture = jest.fn(
      async (_entity: unknown, _path: string) => ok as never,
    );
    const res = await get(
      app({ picture }),
      '/entities/default/component/shop/files/svg/container shop.svg',
    );
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/image\/svg\+xml/);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toMatch(
      /default-src 'none'.*sandbox/,
    );
    expect(res.headers['content-disposition']).toBe(
      'inline; filename="container_shop.svg"',
    );
    expect(picture.mock.calls[0][1]).toBe('svg/container shop.svg');
  });

  it('T-TOPO-FILE-2 answers each reason a file is not served with its own status', async () => {
    const reasons: Array<[string, number]> = [
      ['no-export', 404],
      ['not-listed', 404],
      ['unreadable', 502],
      ['too-large', 413],
      ['integrity', 409],
      ['invalid', 422],
    ];
    for (const [reason, status] of reasons) {
      const a = app({
        picture: (async () => ({ ok: false, reason })) as never,
      });
      const res = await get(a, '/entities/default/component/shop/files/x.svg');
      expect(res.status).toBe(status);
      expect(res.body.error.name).toBe(reason);
    }
  });

  it('T-TOPO-TEXT-1 gives the words of a picture, needs its path, and says when the file is not one', async () => {
    const text = jest.fn(async (_e: unknown, file: string) =>
      file === 'a.md'
        ? { ok: false, reason: 'not-a-picture' }
        : {
            ok: true,
            text: {
              title: 'T',
              description: '',
              elements: [],
              connections: [],
            },
          },
    );
    const a = app({ text: text as never });
    const res = await get(
      a,
      '/entities/default/component/shop/text?file=a.svg',
    );
    expect(res.body.title).toBe('T');
    expect((await get(a, '/entities/default/component/shop/text')).status).toBe(
      400,
    );
    const no = await get(a, '/entities/default/component/shop/text?file=a.md');
    expect(no.status).toBe(422);
    expect(no.body.error.name).toBe('not-a-picture');
  });

  it('T-TOPO-CAT-9 answers with the picture of a System or a Domain, as the caller', async () => {
    const answer = {
      text: 'workspace x "X"',
      problems: [],
      leftOut: 0,
      renderer: 'unavailable',
      reason: 'not-installed',
    };
    const diagram = jest.fn(
      async (e: { kind: string }, _credentials?: unknown) =>
        e.kind === 'System' ? (answer as never) : undefined,
    );
    const system = { ...entity('payments'), kind: 'System' };
    const a = app({}, [system, entity('shop')], { diagram });
    const res = await get(a, '/entities/default/system/payments/diagram');
    expect(res.status).toBe(200);
    expect(res.body).toEqual(answer);
    expect(diagram.mock.calls[0][1]).toEqual(
      expect.objectContaining({ principal: expect.anything() }),
    );
    expect(
      (await get(a, '/entities/default/component/shop/diagram')).status,
    ).toBe(404);
    expect(
      (await get(a, '/entities/default/system/nobody/diagram')).status,
    ).toBe(404);
    expect(
      (await request(a).get('/entities/default/system/payments/diagram'))
        .status,
    ).toBe(401);
  });

  it('T-TOPO-API-1 gives facts and elements to a service as well as to a user, and keeps the other routes for users', async () => {
    const summaries = jest.fn(async (es: unknown[]) =>
      es.map(() => ({ entityRef: 'x', state: 'no-export' })),
    );
    const factsOfSpy = jest.fn(async () => []);
    const a = app({
      summaries: summaries as never,
      summary: factsOfSpy as never,
    });
    const service = mockCredentials.service.header();
    expect(
      (await request(a).get('/facts').set('Authorization', service)).status,
    ).toBe(200);
    expect(
      (await request(a).get('/elements').set('Authorization', service)).status,
    ).toBe(200);
    expect(
      (await request(a).get('/workspaces').set('Authorization', service))
        .status,
    ).toBe(403);
    expect((await request(a).get('/facts')).status).toBe(401);
  });

  it('T-TOPO-API-1 pages the facts and the elements of the entities that name a workspace, and bounds the page', async () => {
    const summary = jest.fn(async (e: { metadata: { name: string } }) => ({
      entityRef: `component:default/${e.metadata.name}`,
      state: 'ok',
      source: 'current',
      files: [],
    }));
    const summaries = jest.fn(
      async (es: Array<{ metadata: { name: string } }>) =>
        es.map(e => ({
          entityRef: `component:default/${e.metadata.name}`,
          state: 'no-export',
        })),
    );
    const a = app(
      { summary: summary as never, summaries: summaries as never },
      [
        entity('a', { 'topologue.dev/workspace': UUID }),
        entity('b'),
        entity('c', { 'topologue.dev/workspace': null }),
      ],
    );
    const facts = await get(a, '/facts?limit=1&offset=1');
    expect(facts.status).toBe(200);
    expect(facts.body).toMatchObject({ total: 2, offset: 1, limit: 1 });
    expect(facts.body.items).toEqual([
      expect.objectContaining({
        entityRef: 'component:default/b',
        current: true,
      }),
    ]);
    const elements = await get(a, '/elements');
    expect(elements.body).toMatchObject({ total: 2, items: [] });
    expect((await get(a, '/facts?limit=101')).status).toBe(400);
    expect((await get(a, '/elements?offset=-1')).status).toBe(400);
  });

  it('T-TOPO-API-2 lists only the workspaces owned by the groups asked for, and refuses more than fifty', async () => {
    const owned = entity('owned');
    owned.relations = [{ type: 'ownedBy', targetRef: 'group:default/team-a' }];
    const summaries = jest.fn(
      async (es: Array<{ metadata: { name: string } }>) =>
        es.map(e => ({ entityRef: e.metadata.name })),
    );
    const a = app({ summaries: summaries as never }, [owned, entity('other')]);
    const res = await get(
      a,
      '/workspaces?owner=group:default/team-a&owner=group:default/team-b',
    );
    expect(res.body.items).toEqual([{ entityRef: 'owned' }]);
    const one = await get(a, '/workspaces?owner=group:default/team-a');
    expect(one.body.total).toBe(1);
    const many = Array.from(
      { length: 51 },
      (_, i) => `owner=group:default/g${i}`,
    );
    expect((await get(a, `/workspaces?${many.join('&')}`)).status).toBe(400);
  });
});
