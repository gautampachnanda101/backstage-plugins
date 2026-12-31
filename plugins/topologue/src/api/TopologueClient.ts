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
  createApiRef,
  type DiscoveryApi,
  type FetchApi,
} from '@backstage/frontend-plugin-api';
import { stringifyEntityRef } from '@backstage/catalog-model';
import type { CatalogApi } from '@backstage/catalog-client';
import { ResponseError } from '@backstage/errors';
import {
  PATH_ANNOTATION,
  type CatalogDiagram,
  WORKSPACE_ANNOTATION,
  type ExportPage,
  type ExportSummary,
  type SvgText,
} from '@gpachnanda/plugin-topologue-common';

/** An entity, as the catalog names it, with its kind in lower case. @public */
export interface EntityName {
  kind: string;
  namespace: string;
  name: string;
}

/** What the topologue backend answers. @public */
export interface TopologueApi {
  /** A page of the entities that name a workspace, with what is known about each export. */
  workspaces(offset: number): Promise<ExportPage<ExportSummary>>;
  /** What is known about the entity's export. */
  summary(entity: EntityName): Promise<ExportSummary>;
  /** The text of one picture of the export, as the backend made it safe. */
  picture(entity: EntityName, file: string): Promise<string>;
  /** What the picture says in words. */
  text(entity: EntityName, file: string): Promise<SvgText>;
  /** The System or Domain of the catalog drawn with Topologue: its text, and its picture when it could be drawn. */
  diagram(entity: EntityName): Promise<CatalogDiagram>;
  /** Whether the cbom plugin has a bill of materials for the entity. It is optional: without the plugin the answer is no. */
  hasCryptography(entity: EntityName): Promise<boolean>;
  /** The catalog entity that carries each element path of the workspace, as entity refs by path (TOPO-UI-5). */
  entitiesByPath(
    workspace: string | undefined,
  ): Promise<Record<string, string>>;
}

/** @public */
export const topologueApiRef = createApiRef<TopologueApi>({
  id: 'plugin.topologue.service',
});

/** How many entities are read from the catalog at a time when the elements of a picture are matched (ADR011). */
const LOOKUP_PAGE = 500;

/** How many workspaces are listed at a time. */
export const PAGE_SIZE = 25;

const pathOf = (e: EntityName) =>
  `/entities/${encodeURIComponent(e.namespace)}/${encodeURIComponent(
    e.kind,
  )}/${encodeURIComponent(e.name)}`;

/** @internal */
export class TopologueClient implements TopologueApi {
  constructor(
    private readonly o: {
      discoveryApi: Pick<DiscoveryApi, 'getBaseUrl'>;
      fetchApi: Pick<FetchApi, 'fetch'>;
      catalogApi: Pick<CatalogApi, 'queryEntities'>;
    },
  ) {}

  private async request(path: string) {
    const base = await this.o.discoveryApi.getBaseUrl('topologue');
    const res = await this.o.fetchApi.fetch(`${base}${path}`);
    if (!res.ok) throw await ResponseError.fromResponse(res);
    return res;
  }

  async workspaces(offset: number) {
    return (await (
      await this.request(`/workspaces?offset=${offset}&limit=${PAGE_SIZE}`)
    ).json()) as ExportPage<ExportSummary>;
  }

  async summary(entity: EntityName) {
    return (await (await this.request(pathOf(entity))).json()) as ExportSummary;
  }

  async picture(entity: EntityName, file: string) {
    const files = file.split('/').map(encodeURIComponent).join('/');
    return (await this.request(`${pathOf(entity)}/files/${files}`)).text();
  }

  async text(entity: EntityName, file: string) {
    return (await (
      await this.request(
        `${pathOf(entity)}/text?file=${encodeURIComponent(file)}`,
      )
    ).json()) as SvgText;
  }

  async diagram(entity: EntityName) {
    return (await (
      await this.request(`${pathOf(entity)}/diagram`)
    ).json()) as CatalogDiagram;
  }

  async hasCryptography(entity: EntityName) {
    try {
      const base = await this.o.discoveryApi.getBaseUrl('cbom');
      const res = await this.o.fetchApi.fetch(
        `${base}/components/${encodeURIComponent(
          entity.namespace,
        )}/${encodeURIComponent(entity.name)}`,
      );
      return (
        res.ok && ((await res.json()) as { state?: string }).state === 'ok'
      );
    } catch {
      return false;
    }
  }

  async entitiesByPath(workspace: string | undefined) {
    const byPath: Record<string, string> = {};
    // a path is only unique inside its workspace
    if (!workspace) return byPath;
    for (let offset = 0; ; offset += LOOKUP_PAGE) {
      const { items } = await this.o.catalogApi.queryEntities({
        filter: { [`metadata.annotations.${WORKSPACE_ANNOTATION}`]: workspace },
        fields: [
          'kind',
          'metadata.name',
          'metadata.namespace',
          `metadata.annotations.${PATH_ANNOTATION}`,
        ],
        orderFields: { field: 'metadata.name', order: 'asc' },
        offset,
        limit: LOOKUP_PAGE,
      });
      for (const e of items) {
        const path = e.metadata.annotations?.[PATH_ANNOTATION];
        // the first entity in name order keeps a path two of them carry
        if (path && !(path in byPath)) byPath[path] = stringifyEntityRef(e);
      }
      if (items.length < LOOKUP_PAGE) return byPath;
    }
  }
}
