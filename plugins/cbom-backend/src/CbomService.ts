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

import type {
  LoggerService,
  UrlReaderService,
} from '@backstage/backend-plugin-api';
import { type Entity, stringifyEntityRef } from '@backstage/catalog-model';
import {
  assetStatus,
  CBOM_LOCATION_ANNOTATION,
  parseCbom,
  type AssetPage,
  type AssetQuery,
  type CbomState,
  type CbomSummary,
  type JudgedAsset,
} from '@gpachnanda/plugin-cbom-common';
import { createHash } from 'node:crypto';
import type { Knex } from 'knex';
import type { CbomSettings } from './config';

const TABLE = 'cbom_components';
const SOURCE_ANNOTATION = 'backstage.io/source-location';

export const refOf = (e: Entity) => stringifyEntityRef(e);

interface Row {
  entity_ref: string;
  state: CbomState;
  url: string | null;
  etag: string | null;
  rules_hash: string;
  spec_version: string | null;
  truncated: boolean | number;
  counts: string;
  assets: string;
  message: string | null;
  collected_at: string;
}

/** The address of a component's CBOM, or undefined when it has nowhere to look (CBOM-COL-1). */
const cbomUrl = (entity: Entity, defaultPath: string): string | undefined => {
  const annotations = entity.metadata.annotations ?? {};
  const named = annotations[CBOM_LOCATION_ANNOTATION];
  if (named?.includes('://')) return named;
  const source = annotations[SOURCE_ANNOTATION]?.replace(/^url:/, '');
  if (!source) return undefined;
  try {
    const base = new URL(source.endsWith('/') ? source : `${source}/`);
    const url = new URL(named ?? defaultPath, base);
    // a relative path stays below the component's own source (CBOM-COL-4)
    return url.href.startsWith(base.href) ? url.href : undefined;
  } catch {
    return undefined;
  }
};

/** The address without what may be a secret: user information, query and fragment (CBOM-API-2). */
function shown(url: string | null): string | undefined {
  if (!url) return undefined;
  const u = new URL(url);
  u.username = '';
  u.password = '';
  u.search = '';
  u.hash = '';
  return u.href;
}

const summaryOf = (row: Row): CbomSummary => {
  const counts = JSON.parse(row.counts) as Record<string, number>;
  return {
    entityRef: row.entity_ref,
    state: row.state,
    sourceUrl: shown(row.url),
    collectedAt: row.collected_at,
    specVersion: row.spec_version ?? undefined,
    total: Object.values(counts).reduce((a, b) => a + b, 0),
    truncated: Boolean(row.truncated),
    counts,
    message: row.message ?? undefined,
  };
};

export interface CbomServiceOptions {
  knex: Knex;
  logger: LoggerService;
  urlReader: Pick<UrlReaderService, 'readUrl'>;
  settings: CbomSettings;
  now?: () => Date;
}

/** Collects each component's CBOM and answers questions about it (SPEC-12). */
export class CbomService {
  /** a change of rules or statuses reads every file again */
  private readonly rulesHash: string;
  private readonly rank: Map<string, number>;

  constructor(private readonly o: CbomServiceOptions) {
    const { rules, statuses } = o.settings;
    this.rulesHash = createHash('sha256')
      .update(JSON.stringify([rules, statuses]))
      .digest('hex');
    this.rank = new Map(statuses.map(s => [s.id, s.rank]));
  }

  /** Reads the CBOM of each component and forgets the others (CBOM-COL-1, CBOM-COL-3). */
  async collect(components: Entity[]): Promise<void> {
    const rows: Array<Pick<Row, 'entity_ref'>> = await this.o
      .knex(TABLE)
      .select('entity_ref');
    const present = new Set(components.map(refOf));
    const gone = rows.map(r => r.entity_ref).filter(r => !present.has(r));
    for (let i = 0; i < gone.length; i += 500) {
      await this.o
        .knex(TABLE)
        .whereIn('entity_ref', gone.slice(i, i + 500))
        .delete();
    }
    for (const component of components) await this.collectOne(component);
  }

  /** Reads a component that was never collected, so a new one does not wait for the schedule (CBOM-COL-5). */
  async ensure(component: Entity): Promise<void> {
    const found = await this.o
      .knex(TABLE)
      .select('entity_ref')
      .where({ entity_ref: refOf(component) })
      .first();
    if (!found) await this.collectOne(component);
  }

  private async collectOne(entity: Entity): Promise<void> {
    const ref = refOf(entity);
    const url = cbomUrl(entity, this.o.settings.defaultPath);
    const before: Row | undefined = await this.o
      .knex<Row>(TABLE)
      .where({ entity_ref: ref })
      .first();
    if (!url) return this.save(ref, { state: 'missing', url: null });

    const unchanged =
      before?.url === url && before.rules_hash === this.rulesHash;
    let text: Buffer;
    let etag: string | undefined;
    try {
      const response = await this.o.urlReader.readUrl(url, {
        etag: unchanged ? before.etag ?? undefined : undefined,
      });
      text = await response.buffer();
      etag = response.etag;
    } catch (e) {
      const name = (e as Error).name;
      if (name === 'NotModifiedError') return undefined;
      if (name === 'NotFoundError') {
        return this.save(ref, { state: 'missing', url });
      }
      // the reason may hold a credential, so only its kind is logged
      this.o.logger.warn(`Could not read the CBOM of ${ref}: ${name}`);
      return this.save(ref, {
        ...(before ?? {}),
        state: 'error',
        url,
        // read again next time
        etag: null,
        message: 'The file could not be read',
      });
    }

    if (text.length > this.o.settings.maxBytes) {
      return this.save(ref, {
        state: 'invalid',
        url,
        etag,
        message: 'The file is too large',
      });
    }
    let cbom;
    try {
      cbom = parseCbom(JSON.parse(text.toString('utf8')));
    } catch {
      return this.save(ref, {
        state: 'invalid',
        url,
        etag,
        message: 'The file is not a CycloneDX JSON document',
      });
    }
    const assets: JudgedAsset[] = cbom.assets.map(a => ({
      ...a,
      status: assetStatus(a, this.o.settings.rules),
    }));
    const counts: Record<string, number> = {};
    for (const a of assets) counts[a.status] = (counts[a.status] ?? 0) + 1;
    const rank = (a: JudgedAsset) => this.rank.get(a.status) as number;
    assets.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
    return this.save(ref, {
      state: 'ok',
      url,
      etag,
      spec_version: cbom.specVersion ?? null,
      truncated: cbom.truncated,
      counts: JSON.stringify(counts),
      assets: JSON.stringify(assets),
    });
  }

  private async save(ref: string, values: Partial<Row>): Promise<void> {
    const row: Row = {
      etag: null,
      spec_version: null,
      truncated: false,
      counts: '{}',
      assets: '[]',
      message: null,
      url: null,
      state: 'missing',
      ...values,
      entity_ref: ref,
      rules_hash: this.rulesHash,
      collected_at: (this.o.now?.() ?? new Date()).toISOString(),
    };
    await this.o.knex(TABLE).insert(row).onConflict('entity_ref').merge();
  }

  /** Every component's summary, in the order of their references. */
  async summaries(refs?: string[]): Promise<CbomSummary[]> {
    const query = this.o
      .knex<Row>(TABLE)
      .select(
        'entity_ref',
        'state',
        'url',
        'spec_version',
        'truncated',
        'counts',
        'message',
        'collected_at',
      )
      .orderBy('entity_ref');
    const rows = (await (refs
      ? query.whereIn('entity_ref', refs)
      : query)) as Row[];
    return rows.map(summaryOf);
  }

  /** One component's summary; one that was never collected is `missing`. */
  async summary(ref: string): Promise<CbomSummary> {
    const [found] = await this.summaries([ref]);
    return (
      found ?? {
        entityRef: ref,
        state: 'missing',
        total: 0,
        truncated: false,
        counts: {},
      }
    );
  }

  private async all(ref: string): Promise<JudgedAsset[]> {
    const row = await this.o
      .knex<Row>(TABLE)
      .select('assets')
      .where({ entity_ref: ref })
      .first();
    return row ? JSON.parse(row.assets) : [];
  }

  /** A page of assets, worst status first. */
  async assets(ref: string, query: AssetQuery): Promise<AssetPage> {
    const { status, type, offset = 0, limit = 25 } = query;
    const q = query.q?.toLowerCase();
    const found = (await this.all(ref)).filter(
      a =>
        (!status || a.status === status) &&
        (!type || a.type === type) &&
        (!q || a.name.toLowerCase().includes(q)),
    );
    return {
      items: found.slice(offset, offset + limit),
      total: found.length,
    };
  }

  async asset(ref: string, id: string): Promise<JudgedAsset | undefined> {
    return (await this.all(ref)).find(a => a.id === id);
  }
}
