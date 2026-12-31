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

import { mockCredentials } from '@backstage/backend-test-utils';
import type { CatalogService } from '@backstage/plugin-catalog-node';
import { listEntities } from './listEntities';
import { entity } from './testFixtures';

describe('listEntities', () => {
  it('T-TOPO-COL-1 reads the catalog a page of 500 at a time until a short page', async () => {
    const calls: Array<{ offset?: number; limit?: number }> = [];
    const catalog = {
      queryEntities: async (request: { offset?: number; limit?: number }) => {
        calls.push(request);
        const count = request.offset === 0 ? 500 : 3;
        return {
          items: Array.from({ length: count }, (_, i) =>
            entity(`e${request.offset}-${i}`),
          ),
        };
      },
    } as unknown as CatalogService;
    const found = await listEntities(catalog, mockCredentials.service());
    expect(found).toHaveLength(503);
    expect(calls.map(c => [c.offset, c.limit])).toEqual([
      [0, 500],
      [500, 500],
    ]);
  });

  it('T-TOPO-LINK-5 asks only for the kinds that have an Architecture tab', async () => {
    const calls: Array<{ filter?: Record<string, unknown> }> = [];
    const catalog = {
      queryEntities: async (request: { filter?: Record<string, unknown> }) => {
        calls.push(request);
        return { items: [] };
      },
    } as unknown as CatalogService;
    await listEntities(catalog, mockCredentials.service());
    expect(calls[0].filter?.kind).toEqual(['component', 'system', 'domain']);
  });

  it('T-TOPO-COL-1 stops after one short page', async () => {
    const catalog = {
      queryEntities: async () => ({ items: [] }),
    } as unknown as CatalogService;
    expect(await listEntities(catalog, mockCredentials.service())).toEqual([]);
  });
});
