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
  DocumentCollatorFactory,
  IndexableDocument,
} from '@backstage/plugin-search-common';
import type {
  ArchitectureElement,
  ArchitectureFact,
  ExportPage,
} from '@gpachnanda/plugin-topologue-common';
import { Readable } from 'node:stream';

const PAGE = 100;

/** What the collator needs to reach the topologue backend. @public */
export interface CollatorOptions {
  /** the address of the topologue backend; it throws when that backend is not installed */
  baseUrl: () => Promise<string>;
  /** a service token for the topologue backend */
  token: () => Promise<string>;
  logger: { warn(message: string): void };
  /** how to call the backend; the default is `fetch` */
  fetchFn?: (
    url: string,
    init: { headers: Record<string, string> },
  ) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;
}

/** What the document of a workspace or of one of its elements carries besides the common fields. @public */
export interface ArchitectureDocument extends IndexableDocument {
  kind: 'workspace' | 'element';
  entityRef: string;
}

/**
 * Indexes each workspace and each element of its first picture, so that search opens the Architecture tab (TOPO-SRCH-1).
 * Without the topologue backend, or when it answers an error, it indexes nothing and does not fail (TOPO-LINK-4).
 * @public
 */
export class TopologueCollatorFactory implements DocumentCollatorFactory {
  readonly type = 'architecture';

  constructor(private readonly o: CollatorOptions) {}

  async getCollator(): Promise<Readable> {
    return Readable.from(this.documents());
  }

  private async *pages<T>(
    base: string,
    route: 'facts' | 'elements',
    token: string,
  ): AsyncGenerator<T> {
    const fetchFn = this.o.fetchFn ?? ((url, init) => fetch(url, init));
    for (let offset = 0; ; offset += PAGE) {
      const res = await fetchFn(
        `${base}/${route}?offset=${offset}&limit=${PAGE}`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      if (!res.ok) {
        this.o.logger.warn(
          `The topologue backend answered ${res.status} for ${route}, so the rest is not indexed`,
        );
        return;
      }
      const body = (await res.json()) as ExportPage<T>;
      yield* body.items;
      if (offset + PAGE >= body.total) return;
    }
  }

  private async *documents(): AsyncGenerator<ArchitectureDocument> {
    let base: string;
    try {
      base = await this.o.baseUrl();
    } catch {
      this.o.logger.warn(
        'The topologue backend is not installed, so there is nothing to index',
      );
      return;
    }
    const token = await this.o.token();
    for await (const f of this.pages<ArchitectureFact>(base, 'facts', token)) {
      if (!f.workspace) continue;
      const { kind, namespace, name } = parseEntityRef(f.entityRef);
      yield {
        title: f.workspace,
        text: `${f.workspace} ${kind} ${name} architecture workspace`,
        location: `/catalog/${namespace}/${kind}/${name}/architecture`,
        kind: 'workspace',
        entityRef: f.entityRef,
        authorization: { resourceRef: f.entityRef },
      };
    }
    for await (const e of this.pages<ArchitectureElement>(
      base,
      'elements',
      token,
    )) {
      const { kind, namespace, name } = parseEntityRef(e.entityRef);
      yield {
        title: e.label,
        text: `${e.label} ${e.path} in ${e.workspace}`,
        location: `/catalog/${namespace}/${kind}/${name}/architecture?view=${encodeURIComponent(
          e.file,
        )}&path=${encodeURIComponent(e.path)}`,
        kind: 'element',
        entityRef: e.entityRef,
        authorization: { resourceRef: e.entityRef },
      };
    }
  }
}
