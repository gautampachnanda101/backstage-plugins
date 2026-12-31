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

import { TopologueClient } from './TopologueClient';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

function setup(respond: (url: string) => Response | Promise<Response>) {
  const asked: string[] = [];
  const queries: object[] = [];
  const client = new TopologueClient({
    discoveryApi: { getBaseUrl: async id => `http://backend/api/${id}` },
    fetchApi: {
      fetch: async (url: any) => {
        asked.push(String(url));
        return respond(String(url));
      },
    },
    catalogApi: {
      queryEntities: async (request: any) => {
        queries.push(request);
        return { items: [], totalItems: 0, pageInfo: {} };
      },
    },
  });
  return { client, asked, queries };
}

const entity = { kind: 'component', namespace: 'default', name: 'shop' };

describe('TopologueClient', () => {
  it('asks the topologue backend for the summary of an entity', async () => {
    const { client, asked } = setup(() => json({ state: 'ok' }));
    expect(await client.summary(entity)).toEqual({ state: 'ok' });
    expect(asked).toEqual([
      'http://backend/api/topologue/entities/default/component/shop',
    ]);
  });

  it('asks for the diagram of a System of the catalog', async () => {
    const { client, asked } = setup(() => json({ text: 'workspace x' }));
    expect(
      await client.diagram({
        kind: 'system',
        namespace: 'default',
        name: 'pay ments',
      }),
    ).toEqual({ text: 'workspace x' });
    expect(asked).toEqual([
      'http://backend/api/topologue/entities/default/system/pay%20ments/diagram',
    ]);
  });

  it('asks for a page of workspaces', async () => {
    const { client, asked } = setup(() => json({ items: [], total: 0 }));
    expect(await client.workspaces(50)).toEqual({ items: [], total: 0 });
    expect(asked[0]).toBe(
      'http://backend/api/topologue/workspaces?offset=50&limit=25',
    );
  });

  it('encodes each part of a name and each part of a file path', async () => {
    const { client, asked } = setup(() => new Response('<svg/>'));
    expect(
      await client.picture(
        { kind: 'component', namespace: 'a b', name: 'c/d' },
        'dir one/x y.svg',
      ),
    ).toBe('<svg/>');
    expect(asked[0]).toBe(
      'http://backend/api/topologue/entities/a%20b/component/c%2Fd/files/dir%20one/x%20y.svg',
    );
  });

  it('asks for the text form of a file', async () => {
    const { client, asked } = setup(() => json({ title: 't' }));
    expect(await client.text(entity, 'a/b.svg')).toEqual({ title: 't' });
    expect(asked[0]).toBe(
      'http://backend/api/topologue/entities/default/component/shop/text?file=a%2Fb.svg',
    );
  });

  it('reports a failed answer with its status', async () => {
    const { client } = setup(() =>
      json({ error: { name: 'NotFoundError', message: 'no' } }, 404),
    );
    await expect(client.summary(entity)).rejects.toThrow(/404/);
  });

  it('T-TOPO-UI-7 maps each element path of a workspace to the entity that carries it, a page at a time', async () => {
    const asked: Array<{ offset?: number; limit?: number; filter?: unknown }> = [];
    const item = (name: string, path?: string) => ({
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'Component',
      metadata: {
        name,
        annotations: path ? { 'topologue.dev/path': path } : ({} as Record<string, string>),
      },
    });
    const client = new TopologueClient({
      discoveryApi: { getBaseUrl: async () => '' },
      fetchApi: { fetch: async () => json({}) },
      catalogApi: {
        queryEntities: async (
          r?: { offset?: number; limit?: number; filter?: unknown },
        ) => {
          asked.push(r!);
          const first = r!.offset === 0;
          return {
            items: first
              ? [item('a', 'shop.a'), item('b', 'shop.a'), ...Array.from({ length: 498 }, (_, i) => item(`n${i}`))]
              : [item('c', 'shop.c')],
            totalItems: 0,
            pageInfo: {},
          };
        },
      },
    });
    expect(await client.entitiesByPath('uuid-1')).toEqual({
      'shop.a': 'component:default/a',
      'shop.c': 'component:default/c',
    });
    expect(asked.map(r => [r.offset, r.limit])).toEqual([[0, 500], [500, 500]]);
    expect(asked[0].filter).toEqual({
      'metadata.annotations.topologue.dev/workspace': 'uuid-1',
    });
  });

  it('knows a component has a bill of materials when the cbom backend says it is read', async () => {
    const { client, asked } = setup(() => json({ state: 'ok' }));
    expect(await client.hasCryptography(entity)).toBe(true);
    expect(asked[0]).toBe('http://backend/api/cbom/components/default/shop');
  });

  it('says no when there is none, when cbom answers an error, and when it is not installed', async () => {
    expect(
      await setup(() => json({ state: 'missing' })).client.hasCryptography(
        entity,
      ),
    ).toBe(false);
    expect(
      await setup(() => json({}, 404)).client.hasCryptography(entity),
    ).toBe(false);
    const absent = new TopologueClient({
      discoveryApi: {
        getBaseUrl: async () => {
          throw new Error('no such plugin');
        },
      },
      fetchApi: { fetch: async () => json({}) },
      catalogApi: {
        queryEntities: async () => ({ items: [], totalItems: 0, pageInfo: {} }),
      } as never,
    });
    expect(await absent.hasCryptography(entity)).toBe(false);
  });

  it('does not look an entity up without a workspace uuid', async () => {
    const { client, queries } = setup(() => json({}));
    expect(await client.entitiesByPath(undefined)).toEqual({});
    expect(queries).toEqual([]);
  });
});
