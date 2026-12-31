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
  WORKSPACE_ANNOTATION,
  describeSvg,
  parseManifest,
  sanitiseSvg,
  sourceState,
  type ExportState,
  type ExportSummary,
  type SourceState,
  type SvgText,
  type TopologueManifest,
} from '@gpachnanda/plugin-topologue-common';
import { createHash } from 'node:crypto';
import type { Knex } from 'knex';
import type { TopologueSettings } from './config';
import {
  manifestCandidates,
  pictureUrl,
  sourceBase,
  sourceFileUrl,
} from './locate';

const TABLE = 'topologue_exports';
const CHUNK = 500;
/** a manifest that lists more source files than this is not checked against them */
const MAX_SOURCE_FILES = 200;
const FETCH_AT_ONCE = 8;
const MAX_SEARCH_FILES = 50;
/** an entity with no export found is searched for again no sooner than this */
const SEARCH_AGAIN_MS = 6 * 60 * 60 * 1000;

const sha256 = (data: string | Buffer) =>
  createHash('sha256').update(data).digest('hex');
const chunks = <T>(items: T[], size: number) =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) =>
    items.slice(i * size, (i + 1) * size),
  );

/** The reference of an entity, as the catalog writes it. */
export const refOf = (e: Entity) => stringifyEntityRef(e);

interface Row {
  entity_ref: string;
  state: ExportState;
  url: string | null;
  etag: string | null;
  manifest: string | null;
  message: string | null;
  collected_at: string;
}

/** The address without what may be a secret: user information, query and fragment (TOPO-FILE-5). */
function shown(url: string): string {
  const u = new URL(url);
  u.username = '';
  u.password = '';
  u.search = '';
  u.hash = '';
  return u.href;
}

/** What reading one candidate address came to. */
type Read =
  | { kind: 'not-modified' }
  | { kind: 'missing' }
  | { kind: 'error' }
  | { kind: 'bad'; state: 'invalid' | 'unsupported'; message: string }
  | { kind: 'manifest'; manifest: TopologueManifest; etag?: string };

/** A file served to a reader, or why it was not (TOPO-FILE-1, TOPO-FILE-2). */
export type PictureResult =
  | {
      ok: true;
      body: Buffer;
      contentType: string;
      disposition: 'inline' | 'attachment';
    }
  | {
      ok: false;
      reason:
        | 'no-export'
        | 'not-listed'
        | 'unreadable'
        | 'too-large'
        | 'integrity'
        | 'invalid';
    };

/** The words of a picture, or why there are none. */
export type TextResult =
  | { ok: true; text: SvgText }
  | {
      ok: false;
      reason: Exclude<PictureResult, { ok: true }>['reason'] | 'not-a-picture';
    };

const TEXT_TYPES = [
  'md',
  'txt',
  'mmd',
  'puml',
  'dot',
  'json',
  'yaml',
  'yml',
  'csv',
];

export interface ExportServiceOptions {
  knex: Knex;
  logger: LoggerService;
  urlReader: Pick<UrlReaderService, 'readUrl' | 'search'>;
  settings: TopologueSettings;
  now: () => Date;
}

/** Finds each entity's Topologue export, checks it against its source and serves its files (SPEC-13). */
export class ExportService {
  private readonly checked = new Map<
    string,
    { at: number; state: SourceState }
  >();

  constructor(private readonly o: ExportServiceOptions) {}

  private now(): Date {
    return this.o.now();
  }

  /** Reads the manifest of each entity and forgets the others (TOPO-COL-1, TOPO-COL-2). */
  async collect(entities: Entity[]): Promise<void> {
    const rows: Array<Pick<Row, 'entity_ref'>> = await this.o
      .knex(TABLE)
      .select('entity_ref');
    const present = new Set(entities.map(refOf));
    const gone = rows.map(r => r.entity_ref).filter(r => !present.has(r));
    for (const refs of chunks(gone, CHUNK)) {
      await this.o.knex(TABLE).whereIn('entity_ref', refs).delete();
      for (const ref of refs) this.checked.delete(ref);
    }
    for (const entity of entities) await this.collectOne(entity);
  }

  /** Reads an entity that was never collected, so a new one does not wait for the schedule (TOPO-COL-3). */
  async ensure(entity: Entity): Promise<void> {
    const found = await this.o
      .knex(TABLE)
      .select('entity_ref')
      .where({ entity_ref: refOf(entity) })
      .first();
    if (!found) await this.collectOne(entity);
  }

  private async collectOne(entity: Entity): Promise<void> {
    const ref = refOf(entity);
    const uuid =
      entity.metadata.annotations?.[WORKSPACE_ANNOTATION]?.toLowerCase();
    if (!uuid) return this.save(ref, { state: 'no-uuid' });
    const before: Row | undefined = await this.o
      .knex<Row>(TABLE)
      .where({ entity_ref: ref })
      .first();
    const candidates = manifestCandidates(entity, before?.url ?? undefined);
    if (!candidates.length) return this.save(ref, { state: 'no-source' });

    // an etag is only good for the same address, the same uuid and a manifest that was read
    const known = before?.state === 'ok' ? this.manifestOf(before) : undefined;
    let problem: { state: ExportState; message: string } | undefined;
    let failed = false;
    for (const url of candidates) {
      const etag =
        known && before?.url === url && known.workspace.uuid === uuid
          ? before.etag ?? undefined
          : undefined;
      const read = await this.read(ref, url, etag);
      if (read.kind === 'not-modified') return undefined;
      if (read.kind === 'error') failed = true;
      if (read.kind === 'bad') {
        problem ??= { state: read.state, message: read.message };
      }
      if (read.kind === 'manifest' && read.manifest.workspace.uuid === uuid) {
        return this.save(ref, {
          state: 'ok',
          url,
          etag: read.etag ?? null,
          manifest: JSON.stringify(read.manifest),
        });
      }
    }
    if (problem) return this.save(ref, problem);
    if (failed) {
      // what was read before is kept, and the next run reads again
      return this.save(ref, {
        ...(before ?? {}),
        state: 'error',
        etag: null,
        message: 'The export could not be read',
      });
    }
    return this.search(entity, uuid, before);
  }

  /** Reads one candidate address. A reason may hold a credential, so only the kind of error is logged. */
  private async read(ref: string, url: string, etag?: string): Promise<Read> {
    let buffer: Buffer;
    let fresh: string | undefined;
    try {
      const response = await this.o.urlReader.readUrl(url, { etag });
      buffer = await response.buffer();
      fresh = response.etag;
    } catch (e) {
      const name = (e as Error).name;
      if (name === 'NotModifiedError') return { kind: 'not-modified' };
      if (name === 'NotFoundError') return { kind: 'missing' };
      this.o.logger.warn(`Could not read the export of ${ref}: ${name}`);
      return { kind: 'error' };
    }
    return { ...this.parse(buffer), ...(fresh ? { etag: fresh } : {}) } as Read;
  }

  private parse(buffer: Buffer): Read {
    if (buffer.length > this.o.settings.maxManifestBytes) {
      return {
        kind: 'bad',
        state: 'invalid',
        message: 'The manifest is too large',
      };
    }
    let json: unknown;
    try {
      json = JSON.parse(buffer.toString('utf8'));
    } catch {
      return {
        kind: 'bad',
        state: 'invalid',
        message: 'The file is not a Topologue manifest',
      };
    }
    const result = parseManifest(json);
    if (result.ok) return { kind: 'manifest', manifest: result.manifest };
    return {
      kind: 'bad',
      state: result.state,
      message:
        result.state === 'unsupported'
          ? 'The manifest is from a version of topo this plugin does not read'
          : 'The file is not a Topologue manifest',
    };
  }

  /** Looks for the manifest below the source location when no candidate held it (TOPO-FIND-2, TOPO-FIND-5). */
  private async search(
    entity: Entity,
    uuid: string,
    before: Row | undefined,
  ): Promise<void> {
    const ref = refOf(entity);
    const base = sourceBase(entity);
    const nothing = (message: string) =>
      this.save(ref, { state: 'no-export', message });
    if (!base) return nothing('No export was found at the address named');
    if (
      before?.state === 'no-export' &&
      this.now().getTime() - Date.parse(before.collected_at) < SEARCH_AGAIN_MS
    ) {
      return undefined;
    }
    let files: Array<{ url: string; content(): Promise<Buffer> }>;
    try {
      files = (
        await this.o.urlReader.search(new URL('**/manifest.json', base).href)
      ).files;
    } catch (e) {
      this.o.logger.warn(
        `Could not search for the export of ${ref}: ${(e as Error).name}`,
      );
      return nothing(
        'The source host cannot search for an export. Name it with topologue.dev/location.',
      );
    }
    const found: Array<{ url: string; manifest: TopologueManifest }> = [];
    for (const file of files
      .filter(f => f.url.endsWith('/manifest.json'))
      .slice(0, MAX_SEARCH_FILES)) {
      try {
        const read = this.parse(await file.content());
        if (read.kind === 'manifest' && read.manifest.workspace.uuid === uuid) {
          found.push({ url: file.url, manifest: read.manifest });
        }
      } catch {
        // a file that cannot be read cannot be the export
      }
    }
    if (found.length > 1) {
      return this.save(ref, {
        state: 'ambiguous',
        message: 'Two exports have this workspace uuid, so none was chosen',
      });
    }
    if (!found.length)
      return nothing('No export with this workspace uuid was found');
    return this.save(ref, {
      state: 'ok',
      url: found[0].url,
      manifest: JSON.stringify(found[0].manifest),
    });
  }

  private async save(ref: string, values: Partial<Row>): Promise<void> {
    const row: Row = {
      etag: null,
      url: null,
      manifest: null,
      message: null,
      state: 'no-export',
      ...values,
      entity_ref: ref,
      collected_at: this.now().toISOString(),
    };
    this.checked.delete(ref);
    await this.o.knex(TABLE).insert(row).onConflict('entity_ref').merge();
  }

  private manifestOf(row: Row): TopologueManifest | undefined {
    return row.manifest
      ? (JSON.parse(row.manifest) as TopologueManifest)
      : undefined;
  }

  private async rowOf(entity: Entity): Promise<Row | undefined> {
    return this.o
      .knex<Row>(TABLE)
      .where({ entity_ref: refOf(entity) })
      .first();
  }

  private summaryOf(row: Row, source?: SourceState): ExportSummary {
    const manifest = this.manifestOf(row);
    return {
      entityRef: row.entity_ref,
      state: row.state,
      ...(row.message ? { message: row.message } : {}),
      ...(row.url ? { location: shown(row.url) } : {}),
      ...(manifest
        ? {
            workspace: manifest.workspace,
            toolVersion: manifest.tool.version,
            formats: manifest.formats,
            files: manifest.files.map(f => ({
              format: f.format,
              path: f.path,
            })),
          }
        : {}),
      ...(source ? { source } : {}),
      collectedAt: row.collected_at,
    };
  }

  /** What is known about an entity's export, with whether it is out of date (TOPO-STALE-2). */
  async summary(entity: Entity): Promise<ExportSummary> {
    await this.ensure(entity);
    const row = (await this.rowOf(entity)) as Row;
    const manifest = this.manifestOf(row);
    const source =
      row.state === 'ok' && manifest
        ? await this.sourceOf(entity, row, manifest)
        : undefined;
    return this.summaryOf(row, source);
  }

  /** What is known about each entity, without reading any file: a list, such as a page of the catalog (TOPO-FILE-4). */
  async summaries(entities: Entity[]): Promise<ExportSummary[]> {
    const refs = entities.map(refOf);
    const rows = new Map<string, Row>();
    for (const batch of chunks(refs, CHUNK)) {
      const found = await this.o.knex<Row>(TABLE).whereIn('entity_ref', batch);
      for (const row of found) rows.set(row.entity_ref, row);
    }
    return refs.map(ref => {
      const row = rows.get(ref);
      return row
        ? this.summaryOf(row)
        : { entityRef: ref, state: 'no-export', message: 'Not collected yet' };
    });
  }

  private async fetchText(
    url: string | undefined,
  ): Promise<string | undefined> {
    if (!url) return undefined;
    try {
      const buffer = await (await this.o.urlReader.readUrl(url)).buffer();
      return buffer.length > this.o.settings.maxFileBytes
        ? undefined
        : buffer.toString('utf8');
    } catch {
      return undefined;
    }
  }

  /** Whether the export matches its source, kept for a while so a page does not fetch every time (TOPO-STALE-1). */
  private async sourceOf(
    entity: Entity,
    row: Row,
    manifest: TopologueManifest,
  ): Promise<SourceState> {
    const cached = this.checked.get(row.entity_ref);
    const now = this.now().getTime();
    if (cached && now - cached.at < this.o.settings.sourceCacheSeconds * 1000)
      return cached.state;
    const base = sourceBase(entity);
    const { files, root } = manifest.source;
    let state: SourceState = 'unknown';
    if (base && row.url && files.length <= MAX_SOURCE_FILES) {
      const texts: Record<string, string | undefined> = {};
      for (const batch of chunks(files, FETCH_AT_ONCE)) {
        await Promise.all(
          batch.map(async f => {
            texts[f.path] = await this.fetchText(
              sourceFileUrl(row.url as string, base, root, f.path),
            );
          }),
        );
      }
      state = sourceState(manifest.source, texts, sha256);
    }
    this.checked.set(row.entity_ref, { at: now, state });
    return state;
  }

  /** One file the manifest lists, made safe to show (TOPO-FILE-1 to TOPO-FILE-3). */
  async picture(entity: Entity, path: string): Promise<PictureResult> {
    await this.ensure(entity);
    const row = (await this.rowOf(entity)) as Row;
    const manifest = this.manifestOf(row);
    if (row.state !== 'ok' || !manifest)
      return { ok: false, reason: 'no-export' };
    const listed = manifest.files.find(f => f.path === path);
    const url = listed && pictureUrl(row.url as string, path);
    if (!listed || !url) return { ok: false, reason: 'not-listed' };
    let body: Buffer;
    try {
      body = await (await this.o.urlReader.readUrl(url)).buffer();
    } catch (e) {
      this.o.logger.warn(
        `Could not read a picture of ${row.entity_ref}: ${(e as Error).name}`,
      );
      return { ok: false, reason: 'unreadable' };
    }
    if (body.length > this.o.settings.maxFileBytes)
      return { ok: false, reason: 'too-large' };
    if (sha256(body) !== listed.sha256)
      return { ok: false, reason: 'integrity' };
    const extension = path.slice(path.lastIndexOf('.') + 1).toLowerCase();
    if (extension === 'svg') {
      const safe = sanitiseSvg(body.toString('utf8'));
      if (!safe) return { ok: false, reason: 'invalid' };
      return {
        ok: true,
        body: Buffer.from(safe),
        contentType: 'image/svg+xml',
        disposition: 'inline',
      };
    }
    if (TEXT_TYPES.includes(extension)) {
      return {
        ok: true,
        body,
        contentType: 'text/plain; charset=utf-8',
        disposition: 'inline',
      };
    }
    return {
      ok: true,
      body,
      contentType: 'application/octet-stream',
      disposition: 'attachment',
    };
  }

  /** A picture in words (TOPO-TEXT-1). */
  async text(entity: Entity, path: string): Promise<TextResult> {
    const picture = await this.picture(entity, path);
    if (!picture.ok) return picture;
    if (picture.contentType !== 'image/svg+xml')
      return { ok: false, reason: 'not-a-picture' };
    return { ok: true, text: describeSvg(picture.body.toString('utf8')) };
  }
}
