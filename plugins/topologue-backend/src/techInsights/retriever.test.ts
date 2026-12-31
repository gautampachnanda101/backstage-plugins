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

import type { FactRetrieverContext } from '@backstage-community/plugin-tech-insights-node';
import { createTopologueFactRetriever } from './retriever';

const fact = (name: string, over: Record<string, unknown> = {}) => ({
  entityRef: `component:default/${name}`,
  state: 'ok',
  source: 'current',
  current: true,
  hasOwner: true,
  ...over,
});

function context(over: Record<string, unknown> = {}) {
  const warn = jest.fn();
  const ctx = {
    logger: { warn },
    discovery: { getBaseUrl: jest.fn(async () => 'http://x/api/topologue') },
    auth: {
      getOwnServiceCredentials: jest.fn(async () => ({})),
      getPluginRequestToken: jest.fn(async () => ({ token: 'tok' })),
    },
    ...over,
  } as unknown as FactRetrieverContext;
  return { ctx, warn };
}
const page = (items: unknown[], total: number, offset = 0) => ({
  ok: true,
  status: 200,
  json: async () => ({ items, total, offset, limit: 100 }),
});

describe('the Tech Insights fact retriever', () => {
  it('T-TOPO-INS-1 turns each entity into its four facts, with a service token, a page at a time', async () => {
    const fetchFn = jest
      .fn()
      .mockResolvedValueOnce(
        page(
          Array.from({ length: 100 }, (_, i) => fact(`c${i}`)),
          101,
        ),
      )
      .mockResolvedValueOnce(
        page(
          [
            fact('late', {
              state: 'no-export',
              source: undefined,
              current: false,
              hasOwner: false,
            }),
          ],
          101,
          100,
        ),
      );
    const { ctx } = context();
    const result = await createTopologueFactRetriever({ fetchFn }).handler(ctx);
    expect(result).toHaveLength(101);
    expect(result[0]).toEqual({
      entity: { kind: 'component', namespace: 'default', name: 'c0' },
      facts: {
        hasExport: true,
        exportState: 'ok',
        exportCurrent: true,
        hasOwner: true,
      },
    });
    expect(result[100].facts).toEqual({
      hasExport: false,
      exportState: 'no-export',
      exportCurrent: false,
      hasOwner: false,
    });
    expect(fetchFn).toHaveBeenNthCalledWith(
      1,
      'http://x/api/topologue/facts?offset=0&limit=100',
      { headers: { Authorization: 'Bearer tok' } },
    );
    expect(fetchFn.mock.calls[1][0]).toContain('offset=100');
    expect(ctx.auth.getPluginRequestToken).toHaveBeenCalledWith({
      onBehalfOf: {},
      targetPluginId: 'topologue',
    });
  });

  it('T-TOPO-LINK-4 gives no facts, and no error, when the topologue plugin is not installed', async () => {
    const { ctx, warn } = context({
      discovery: {
        getBaseUrl: async () => {
          throw new Error('no such plugin');
        },
      },
    });
    const fetchFn = jest.fn();
    expect(
      await createTopologueFactRetriever({ fetchFn }).handler(ctx),
    ).toEqual([]);
    expect(fetchFn).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('topologue backend'),
    );
  });

  it('T-TOPO-LINK-4 gives no facts, and no error, when the topologue plugin answers an error', async () => {
    const { ctx, warn } = context();
    const fetchFn = jest.fn().mockResolvedValue({ ok: false, status: 503 });
    expect(
      await createTopologueFactRetriever({ fetchFn }).handler(ctx),
    ).toEqual([]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('503'));
  });

  it('T-TOPO-LINK-4 keeps the facts of the pages it read when a later page fails, and says so', async () => {
    const fetchFn = jest
      .fn()
      .mockResolvedValueOnce(
        page(
          Array.from({ length: 100 }, (_, i) => fact(`c${i}`)),
          150,
        ),
      )
      .mockResolvedValueOnce({ ok: false, status: 502 });
    const { ctx, warn } = context();
    const result = await createTopologueFactRetriever({ fetchFn }).handler(ctx);
    expect(result).toHaveLength(100);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('502'));
  });

  it('T-TOPO-INS-1 calls fetch when no other way is given', async () => {
    const fetchSpy = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(page([fact('a')], 1) as unknown as Response);
    try {
      const { ctx } = context();
      const result = await createTopologueFactRetriever({}).handler(ctx);
      expect(result).toHaveLength(1);
      expect(fetchSpy).toHaveBeenCalledWith(
        'http://x/api/topologue/facts?offset=0&limit=100',
        { headers: { Authorization: 'Bearer tok' } },
      );
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('T-TOPO-INS-1 describes the facts it holds and nothing else, for the kinds that name a workspace', () => {
    const r = createTopologueFactRetriever({});
    expect(Object.keys(r.schema).sort()).toEqual([
      'exportCurrent',
      'exportState',
      'hasExport',
      'hasOwner',
    ]);
    expect(r.id).toBe('topologueFactRetriever');
    expect(r.entityFilter).toEqual([
      { kind: 'component' },
      { kind: 'system' },
      { kind: 'domain' },
    ]);
  });
});
