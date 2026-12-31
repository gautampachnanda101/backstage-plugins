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

import { type Entity, stringifyEntityRef } from '@backstage/catalog-model';
import type {
  ArchitectureElement,
  ArchitectureFact,
} from '@gpachnanda/plugin-topologue-common';
import type { ExportService } from './ExportService';

/** The most elements kept of one workspace (TOPO-API-1, ADR011). */
export const MAX_ELEMENTS = 500;
/** How many entities are read at once, because each may fetch its source files (ADR011). */
const AT_ONCE = 5;

/** Where a skipped entity is said, without why: an error may repeat what a file held (TOPO-COL-1). */
export interface Warner {
  warn(message: string): void;
}

/** Runs `fn` over the items a few at a time, and returns the answers in the order of the items. */
async function inBatches<T, R>(
  items: T[],
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += AT_ONCE) {
    out.push(...(await Promise.all(items.slice(i, i + AT_ONCE).map(fn))));
  }
  return out;
}

/** What each entity's export is, for Tech Insights. One that cannot be read is `error`, not a failed page (TOPO-INS-1). */
export async function factsOf(
  service: Pick<ExportService, 'summary'>,
  entities: Entity[],
  logger?: Warner,
): Promise<ArchitectureFact[]> {
  return inBatches(entities, async (entity): Promise<ArchitectureFact> => {
    const hasOwner = Boolean(entity.spec?.owner);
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
      const entityRef = stringifyEntityRef(entity);
      logger?.warn(`Could not read the architecture export of ${entityRef}`);
      return { entityRef, state: 'error', current: false, hasOwner };
    }
  });
}

/**
 * The elements of the first picture of each workspace, for search (TOPO-SRCH-1). It asks for the summaries of the
 * whole page at once, which read no source file, because it needs the files and not whether the export is current.
 */
export async function elementsOf(
  service: Pick<ExportService, 'summaries' | 'text'>,
  entities: Entity[],
  logger?: Warner,
): Promise<ArchitectureElement[]> {
  const summaries = await service.summaries(entities);
  const found: ArchitectureElement[] = [];
  const pairs = entities.map((entity, i) => ({ entity, s: summaries[i] }));
  const lists = await inBatches(pairs, async ({ entity, s }) => {
    const file = s.files?.find(f => f.format === 'svg')?.path;
    if (s.state !== 'ok' || !file) return [];
    try {
      const text = await service.text(entity, file);
      if (!text.ok) return [];
      return text.text.elements.slice(0, MAX_ELEMENTS).map(
        (e): ArchitectureElement => ({
          entityRef: s.entityRef,
          workspace: s.workspace?.title ?? '',
          file,
          path: e.path,
          ...(e.id === undefined ? {} : { id: e.id }),
          label: e.label,
        }),
      );
    } catch {
      logger?.warn(`Could not read the elements of ${s.entityRef}`);
      return [];
    }
  });
  for (const list of lists) found.push(...list);
  return found;
}
