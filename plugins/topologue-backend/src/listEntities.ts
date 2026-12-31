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

import type { BackstageCredentials } from '@backstage/backend-plugin-api';
import { CATALOG_FILTER_EXISTS } from '@backstage/catalog-client';
import type { Entity } from '@backstage/catalog-model';
import type { CatalogService } from '@backstage/plugin-catalog-node';
import {
  ARCHITECTURE_KINDS,
  WORKSPACE_ANNOTATION,
} from '@gpachnanda/plugin-topologue-common';

const PAGE = 500;

/** Every entity the credentials can read that names a workspace, a page at a time (TOPO-COL-1, ADR011). */
export async function listEntities(
  catalog: CatalogService,
  credentials: BackstageCredentials,
): Promise<Entity[]> {
  const found: Entity[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { items } = await catalog.queryEntities(
      {
        filter: {
          [`metadata.annotations.${WORKSPACE_ANNOTATION}`]:
            CATALOG_FILTER_EXISTS,
          kind: [...ARCHITECTURE_KINDS],
        },
        orderFields: { field: 'metadata.name', order: 'asc' },
        fields: [
          'kind',
          'metadata.name',
          'metadata.namespace',
          'metadata.annotations',
        ],
        offset,
        limit: PAGE,
      },
      { credentials },
    );
    found.push(...items);
    if (items.length < PAGE) return found;
  }
}
