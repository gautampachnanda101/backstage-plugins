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
  judge,
  CBOM_LOCATION_ANNOTATION,
  parseCbom,
  type AlgorithmUse,
  type AssetQuery,
  type ExpiringCertificate,
  type CbomState,
  type CbomSummary,
  type Page,
  type JudgedAsset,
} from '@gpachnanda/plugin-cbom-common';
import { createHash } from 'node:crypto';
import type { Knex } from 'knex';
import type { CbomSettings } from './config';

const TABLE = 'cbom_components';
const ASSETS = 'cbom_assets';
const CHUNK = 500;

const chunks = <T>(items: T[]) =>
  Array.from({ length: Math.ceil(items.length / CHUNK) }, (_, i) =>
    items.slice(i * CHUNK, (i + 1) * CHUNK),
  );
const SOURCE_ANNOTATION = 'backstage.io/source-location';

export const refOf = (e: Entity) => stringifyEntityRef(e);

interface Row {
  entity_ref: string;
  state: CbomState;
  url: string | null;
  etag: string | null;
  rules_hash: string;
  spec_version: string | null;
  scanned_at: string | null;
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
    scannedAt: row.scanned_at ?? undefined,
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
    for (const refs of chunks(gone)) {
      await this.o.knex(TABLE).whereIn('entity_ref', refs).delete();
      await this.o.knex(ASSETS).whereIn('entity_ref', refs).delete();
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
      ...judge(a, this.o.settings.rules),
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
      scanned_at: cbom.scannedAt ?? null,
      truncated: cbom.truncated,
      counts: JSON.stringify(counts),
      assets: JSON.stringify(assets),
    });
  }

  private async save(ref: string, values: Partial<Row>): Promise<void> {
    const row: Row = {
      etag: null,
      spec_version: null,
      scanned_at: null,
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
    await this.o.knex.transaction(async trx => {
      await trx(TABLE).insert(row).onConflict('entity_ref').merge();
      await trx(ASSETS).where({ entity_ref: ref }).delete();
      const assets = (JSON.parse(row.assets) as JudgedAsset[]).map(a => ({
        entity_ref: ref,
        asset_id: a.id,
        name: a.name,
        status: a.status,
        expires: a.expires ?? null,
      }));
      if (assets.length) await trx.batchInsert(ASSETS, assets, 100);
    });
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
        'scanned_at',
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
  async assets(ref: string, query: AssetQuery): Promise<Page<JudgedAsset>> {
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

  /** The rows of the asset index for these components, a chunk at a time. */
  private async indexed(refs: string[]) {
    const rows: Array<{
      entity_ref: string;
      asset_id: string;
      name: string;
      status: string;
      expires: string | null;
    }> = [];
    for (const some of chunks(refs)) {
      rows.push(
        ...(await this.o.knex(ASSETS).select().whereIn('entity_ref', some)),
      );
    }
    return rows;
  }

  /** The components, of these, with an asset of this name. */
  async usersOf(name: string, refs: string[]): Promise<string[]> {
    const found = new Set(
      (await this.indexed(refs))
        .filter(r => r.name.toLowerCase() === name.toLowerCase())
        .map(r => r.entity_ref),
    );
    return [...found].sort((a, b) => a.localeCompare(b));
  }

  /** Each asset name and who uses it: the worst status first, then the most used (CBOM-ORG-2). */
  async algorithms(
    refs: string[],
    offset: number,
    limit: number,
  ): Promise<Page<AlgorithmUse>> {
    const byName = new Map<string, AlgorithmUse & { users: Set<string> }>();
    for (const r of await this.indexed(refs)) {
      const key = r.name.toLowerCase();
      const found = byName.get(key) ?? {
        name: r.name,
        status: r.status,
        components: [],
        users: new Set<string>(),
      };
      byName.set(key, found);
      found.users.add(r.entity_ref);
      if (this.rankOf(r.status) < this.rankOf(found.status)) {
        found.status = r.status;
      }
    }
    const all = [...byName.values()].sort(
      (a, b) =>
        this.rankOf(a.status) - this.rankOf(b.status) ||
        b.users.size - a.users.size ||
        a.name.localeCompare(b.name),
    );
    return {
      items: all.slice(offset, offset + limit).map(a => ({
        name: a.name,
        status: a.status,
        components: [...a.users].sort((x, y) => x.localeCompare(y)),
      })),
      total: all.length,
    };
  }

  /** Certificates of these components that have expired or expire within the window, soonest first. */
  async expiring(refs: string[]): Promise<ExpiringCertificate[]> {
    const until =
      (this.o.now?.() ?? new Date()).getTime() +
      this.o.settings.expiryWindowDays * 86_400_000;
    return (await this.indexed(refs))
      .filter(r => r.expires && Date.parse(r.expires) <= until)
      .map(r => ({
        entityRef: r.entity_ref,
        assetId: r.asset_id,
        name: r.name,
        expires: r.expires as string,
      }))
      .sort((a, b) => Date.parse(a.expires) - Date.parse(b.expires));
  }

  /** Assets of a component with a flagged status (CBOM-RULE-5). */
  async flagged(refs: string[]) {
    const flagged = new Set(
      this.o.settings.statuses.filter(s => s.flagged).map(s => s.id),
    );
    return (await this.indexed(refs)).filter(r => flagged.has(r.status));
  }

  /** The file as it is now, for download. */
  async file(component: Entity): Promise<Buffer | undefined> {
    const url = cbomUrl(component, this.o.settings.defaultPath);
    if (!url) return undefined;
    try {
      const text = await (await this.o.urlReader.readUrl(url)).buffer();
      return text.length > this.o.settings.maxBytes ? undefined : text;
    } catch (e) {
      this.o.logger.warn(
        `Could not read the CBOM of ${refOf(component)}: ${(e as Error).name}`,
      );
      return undefined;
    }
  }

  private rankOf(status: string): number {
    return this.rank.get(status) as number;
  }
}
