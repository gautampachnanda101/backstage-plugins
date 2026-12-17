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
import {
  parseEntityRef,
  stringifyEntityRef,
  type Entity,
} from '@backstage/catalog-model';
import {
  CATALOG_FILTER_EXISTS,
  type EntityFilterQuery,
} from '@backstage/catalog-client';
import type { CatalogService } from '@backstage/plugin-catalog-node';
import {
  matchesName,
  type AssetDecision,
} from '@gpachnanda/plugin-cbom-common';
import { PAGE } from './listComponents';

/** A decision that configuration names for assets, when the record itself does not (CBOM-DEC-2). */
export interface ConfiguredDecision {
  names: string[];
  record: string;
  components?: string[];
}

interface Candidate {
  names: string[];
  components?: string[];
  decision: AssetDecision;
}

const text = (v: unknown) => (typeof v === 'string' ? v : undefined);

const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter(x => typeof x === 'string') : [];

const toDecision = (
  e: Entity,
  source: AssetDecision['source'],
): AssetDecision => ({
  entityRef: stringifyEntityRef(e),
  title: e.metadata.title ?? e.metadata.name,
  status: text(e.spec?.status),
  date: text(e.spec?.date),
  owner: text(e.spec?.owner),
  source,
});

async function all(
  catalog: CatalogService,
  filter: EntityFilterQuery,
  credentials: BackstageCredentials,
): Promise<Entity[]> {
  const found: Entity[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { items } = await catalog.getEntities(
      {
        filter,
        fields: ['kind', 'metadata', 'spec', 'relations'],
        offset,
        limit: PAGE,
      },
      { credentials },
    );
    found.push(...items);
    if (items.length < PAGE) return found;
  }
}

/** Which records chose which assets, as far as the caller can read them (SPEC-12 §6). */
export class Decisions {
  private constructor(private readonly candidates: Candidate[]) {}

  static async load(
    catalog: CatalogService,
    configured: ConfiguredDecision[],
    credentials: BackstageCredentials,
  ): Promise<Decisions> {
    const records = await all(
      catalog,
      [
        { kind: 'ADR', 'spec.crypto': CATALOG_FILTER_EXISTS },
        { kind: 'RFC', 'spec.crypto': CATALOG_FILTER_EXISTS },
      ],
      credentials,
    );
    const candidates: Candidate[] = records.map(e => ({
      names: strings(e.spec?.crypto),
      // a record without `decision-for` speaks for no component
      components: strings(e.spec?.decisionFor).map(r =>
        stringifyEntityRef(
          parseEntityRef(r, {
            defaultKind: 'component',
            defaultNamespace: e.metadata.namespace ?? 'default',
          }),
        ),
      ),
      decision: toDecision(e, 'record'),
    }));
    if (configured.length) {
      const { items } = await catalog.getEntitiesByRefs(
        { entityRefs: configured.map(c => c.record) },
        { credentials },
      );
      configured.forEach((c, i) => {
        const record = items[i];
        if (record) {
          candidates.push({
            names: c.names,
            components: c.components,
            decision: toDecision(record, 'config'),
          });
        }
      });
    }
    return new Decisions(candidates);
  }

  /** The decisions for one asset of a component: what records say, else what configuration says. */
  of(componentRef: string, assetName: string): AssetDecision[] {
    const matching = this.candidates.filter(
      c =>
        (!c.components || c.components.includes(componentRef)) &&
        matchesName(assetName, c.names),
    );
    const said = matching.filter(c => c.decision.source === 'record');
    return (said.length ? said : matching).map(c => c.decision);
  }
}
