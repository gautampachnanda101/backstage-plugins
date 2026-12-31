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

import { parseEntityRef } from '@backstage/catalog-model';
import type {
  FactRetriever,
  FactRetrieverContext,
} from '@backstage-community/plugin-tech-insights-node';
import type {
  ArchitectureFact,
  ExportPage,
} from '@gpachnanda/plugin-topologue-common';

const PAGE = 100;

/** What the retriever needs besides Tech Insights' own context. @public */
export interface TopologueFactRetrieverOptions {
  /** how to call the topologue backend; the default is `fetch` */
  fetchFn?: (
    url: string,
    init: { headers: Record<string, string> },
  ) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;
}

/**
 * Facts about the architecture export of each Component, System and Domain, read from the topologue backend with a
 * service token (TOPO-INS-1). Without that backend, or when it answers an error, there are no facts and no failure
 * (TOPO-LINK-4).
 * @public
 */
export function createTopologueFactRetriever(
  o: TopologueFactRetrieverOptions,
): FactRetriever {
  const fetchFn = o.fetchFn ?? ((url, init) => fetch(url, init));
  return {
    id: 'topologueFactRetriever',
    version: '1.0.0',
    title: 'Architecture exports',
    description:
      'Whether each Component, System and Domain has a Topologue export, whether it is current, and whether the entity has an owner.',
    entityFilter: [
      { kind: 'component' },
      { kind: 'system' },
      { kind: 'domain' },
    ],
    schema: {
      hasExport: {
        type: 'boolean',
        description: 'The entity has a Topologue export that could be read',
      },
      exportState: {
        type: 'string',
        description:
          'ok, no-export, ambiguous, unsupported, invalid, no-uuid, no-source or error',
      },
      exportCurrent: {
        type: 'boolean',
        description:
          'The export matches its source; false when it is out of date or cannot be told',
      },
      hasOwner: { type: 'boolean', description: 'The entity names an owner' },
    },
    handler: async (ctx: FactRetrieverContext) => {
      let base: string;
      try {
        base = await ctx.discovery.getBaseUrl('topologue');
      } catch {
        ctx.logger.warn(
          'The topologue backend is not installed, so there are no architecture facts',
        );
        return [];
      }
      const { token } = await ctx.auth.getPluginRequestToken({
        onBehalfOf: await ctx.auth.getOwnServiceCredentials(),
        targetPluginId: 'topologue',
      });
      const out = [];
      for (let offset = 0; ; offset += PAGE) {
        const res = await fetchFn(
          `${base}/facts?offset=${offset}&limit=${PAGE}`,
          { headers: { Authorization: `Bearer ${token}` } },
        );
        if (!res.ok) {
          ctx.logger.warn(
            `The topologue backend answered ${res.status}, so ${
              out.length
                ? 'only the facts read so far are kept'
                : 'there are no architecture facts'
            }`,
          );
          return out;
        }
        const body = (await res.json()) as ExportPage<ArchitectureFact>;
        for (const f of body.items) {
          const { kind, namespace, name } = parseEntityRef(f.entityRef);
          out.push({
            entity: { kind, namespace, name },
            facts: {
              hasExport: f.state === 'ok',
              exportState: f.state,
              exportCurrent: f.current,
              hasOwner: f.hasOwner,
            },
          });
        }
        if (offset + PAGE >= body.total) return out;
      }
    },
  };
}
