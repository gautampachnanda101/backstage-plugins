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

import type { Entity } from '@backstage/catalog-model';
import type {
  ArchitectureElement,
  ArchitectureFact,
} from '@gpachnanda/plugin-topologue-common';
import type { ExportService } from './ExportService';

/** The most elements kept of one workspace (TOPO-API-1, ADR011). */
export const MAX_ELEMENTS = 500;

/** What each entity's export is, for Tech Insights (TOPO-INS-1). One that cannot be read is `error`, not a failed page. */
export async function factsOf(
  service: Pick<ExportService, 'summary'>,
  entities: Entity[],
): Promise<ArchitectureFact[]> {
  return Promise.all(
    entities.map(async (entity): Promise<ArchitectureFact> => {
      const hasOwner = Boolean(entity.spec?.owner);
      const entityRef = `${entity.kind}:${
        entity.metadata.namespace ?? 'default'
      }/${entity.metadata.name}`.toLocaleLowerCase('en-US');
      try {
        const s = await service.summary(entity);
        return {
          entityRef: s.entityRef,
          state: s.state,
          ...(s.workspace ? { workspace: s.workspace.title } : {}),
          ...(s.source ? { source: s.source } : {}),
          current: s.source === 'current',
          hasOwner,
        };
      } catch {
        return { entityRef, state: 'error', current: false, hasOwner };
      }
    }),
  );
}

/** The elements of the first picture of each workspace, for search (TOPO-SRCH-1). */
export async function elementsOf(
  service: Pick<ExportService, 'summary' | 'text'>,
  entities: Entity[],
): Promise<ArchitectureElement[]> {
  const found: ArchitectureElement[] = [];
  for (const entity of entities) {
    try {
      const s = await service.summary(entity);
      const file = s.files?.find(f => f.format === 'svg')?.path;
      if (s.state !== 'ok' || !file) continue;
      const text = await service.text(entity, file);
      if (!text.ok) continue;
      for (const e of text.text.elements.slice(0, MAX_ELEMENTS)) {
        found.push({
          entityRef: s.entityRef,
          workspace: s.workspace?.title ?? '',
          file,
          path: e.path,
          ...(e.id === undefined ? {} : { id: e.id }),
          label: e.label,
        });
      }
    } catch {
      // one workspace that cannot be read must not stop the page
    }
  }
  return found;
}
