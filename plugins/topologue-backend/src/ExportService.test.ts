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

import { TestDatabases, mockServices } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import { NotFoundError, NotModifiedError } from '@backstage/errors';
import { resolve } from 'node:path';
import { ExportService, refOf } from './ExportService';
import { topologueSettingsFromConfig } from './config';
import {
  BASE,
  OTHER_UUID,
  PICTURE,
  SOURCE_TEXT,
  UUID,
  entity,
  manifestText,
  sha256,
  shopFiles,
  type Served,
} from './testFixtures';

const databases = TestDatabases.create({ ids: ['SQLITE_3'] });
const MANIFEST = `${BASE}architecture/manifest.json`;

async function setup(
  files: Record<string, Served>,
  search?: Record<string, Served> | Error,
  config: object = {},
) {
  const knex = await databases.init('SQLITE_3');
  await knex.migrate.latest({ directory: resolve(__dirname, '../migrations') });
  const reads: Array<[string, string | undefined]> = [];
  let searches = 0;
  let clock = new Date('2026-12-30T10:00:00Z');
  const logger = mockServices.logger.mock();
  const service = new ExportService({
    knex,
    logger,
    settings: topologueSettingsFromConfig(
      new ConfigReader({ topologue: config }),
    ),
    now: () => clock,
    urlReader: {
      readUrl: async (url: string, options?: { etag?: string }) => {
        reads.push([url, options?.etag]);
        const file = files[url];
        if (!file) throw new NotFoundError('no file');
        if (file.error) throw file.error;
        if (options?.etag && options.etag === file.etag)
          throw new NotModifiedError();
        return {
          buffer: async () => Buffer.from(file.text ?? ''),
          etag: file.etag,
        } as never;
      },
      search: async () => {
        searches++;
        if (search instanceof Error) throw search;
        return {
          etag: 'x',
          files: Object.entries(search ?? {}).map(([url, f]) => ({
            url,
            content: async () => {
              if (f.error) throw f.error;
              return Buffer.from(f.text ?? '');
            },
          })),
        } as never;
      },
    },
  });
  return {
    service,
    knex,
    reads,
    logger,
    searches: () => searches,
    advance: (ms: number) => (clock = new Date(clock.getTime() + ms)),
  };
}

const stateOf = async (service: ExportService, e = entity()) =>
  (await service.summary(e)).state;

describe('ExportService.collect', () => {
  it('T-TOPO-COL-1 finds the export at the default place and says where', async () => {
    const { service } = await setup(shopFiles());
    await service.collect([entity()]);
    const summary = await service.summary(entity());
    expect(summary).toMatchObject({
      entityRef: 'component:default/shop',
      state: 'ok',
      location: MANIFEST,
      toolVersion: '0.1.0',
      formats: ['svg', 'markdown'],
      workspace: { id: 'shop', uuid: UUID, title: 'Shop' },
    });
    expect(summary.files).toEqual([
      { format: 'svg', path: 'container-shop.svg' },
      { format: 'markdown', path: 'architecture.md' },
    ]);
  });

  it('T-TOPO-FIND-1 tries the annotation first, and passes over a manifest with another uuid', async () => {
    const files = {
      ...shopFiles('docs/arch/'),
      [MANIFEST]: { text: manifestText({ uuid: OTHER_UUID }) },
    };
    const { service, reads } = await setup(files);
    await service.collect([
      entity('shop', { 'topologue.dev/location': 'docs/arch' }),
    ]);
    expect(await stateOf(service)).toBe('ok');
    expect(reads[0][0]).toBe(`${BASE}docs/arch/manifest.json`);
    // a workspace in another folder, with another uuid, is passed over, then the right one is found
    const { service: other } = await setup({
      ...shopFiles(),
      [`${BASE}docs/manifest.json`]: {
        text: manifestText({ uuid: OTHER_UUID }),
      },
    });
    await other.collect([entity('shop', { 'topologue.dev/location': 'docs' })]);
    expect((await other.summary(entity())).location).toBe(MANIFEST);
  });

  it('T-TOPO-FIND-1 reads the uuid in any case', async () => {
    const { service } = await setup(shopFiles());
    await service.collect([
      entity('shop', { 'topologue.dev/workspace': UUID.toUpperCase() }),
    ]);
    expect(await stateOf(service)).toBe('ok');
  });

  it('T-TOPO-FIND-4 says no-uuid and no-source, and never reads for them', async () => {
    const { service, reads } = await setup(shopFiles());
    await service.collect([
      entity('a', { 'topologue.dev/workspace': null }),
      entity('b', { 'backstage.io/source-location': null }),
    ]);
    expect(
      await stateOf(service, entity('a', { 'topologue.dev/workspace': null })),
    ).toBe('no-uuid');
    expect(
      await stateOf(
        service,
        entity('b', { 'backstage.io/source-location': null }),
      ),
    ).toBe('no-source');
    expect(reads).toEqual([]);
  });

  it('T-TOPO-COL-1 records an unreadable, unsupported or oversize manifest, and repeats none of it', async () => {
    const cases: Array<[Record<string, Served>, string, object?]> = [
      [{ [MANIFEST]: { text: 'not json SECRET' } }, 'invalid'],
      [
        { [MANIFEST]: { text: '{"schema":"other/1","x":"SECRET"}' } },
        'invalid',
      ],
      [
        {
          [MANIFEST]: {
            text: manifestText({ schema: 'topologue-manifest/9' }),
          },
        },
        'unsupported',
      ],
      [
        { [MANIFEST]: { text: manifestText() } },
        'invalid',
        { maxManifestBytes: 10 },
      ],
    ];
    for (const [files, state, config] of cases) {
      const { service } = await setup(files, {}, config);
      await service.collect([entity()]);
      const summary = await service.summary(entity());
      expect(summary.state).toBe(state);
      expect(JSON.stringify(summary)).not.toContain('SECRET');
      expect(summary.message).toBeTruthy();
    }
  });

  it('T-TOPO-COL-1 records a failed read as an error that holds no reason, and keeps what was read before', async () => {
    const files = shopFiles();
    const { service, logger } = await setup(files);
    await service.collect([entity()]);
    files[MANIFEST] = { error: new Error('token SECRET') };
    await service.collect([entity()]);
    const summary = await service.summary(entity());
    expect(summary.state).toBe('error');
    expect(summary.message).toBe('The export could not be read');
    expect(summary.workspace?.id).toBe('shop');
    expect(JSON.stringify(summary)).not.toContain('SECRET');
    expect(JSON.stringify((logger.warn as jest.Mock).mock.calls)).not.toContain(
      'SECRET',
    );
    // the next run reads again, and recovers
    files[MANIFEST] = { text: manifestText(), etag: 'e2' };
    await service.collect([entity()]);
    expect(await stateOf(service)).toBe('ok');
  });

  it('T-TOPO-COL-1 records an error for an entity whose first read failed', async () => {
    const { service } = await setup({
      [MANIFEST]: { error: new Error('down') },
    });
    await service.collect([entity()]);
    expect(await stateOf(service)).toBe('error');
  });

  it('T-TOPO-COL-2 sends the etag it has, reads nothing again when it is unchanged, and forgets what left', async () => {
    const { service, reads, knex } = await setup(shopFiles());
    await service.collect([entity(), entity('gone')]);
    expect(reads.filter(([u]) => u === MANIFEST)[0][1]).toBeUndefined();
    reads.length = 0;
    await service.collect([entity(), entity('gone')]);
    expect(reads.filter(([u]) => u === MANIFEST)).toEqual([
      [MANIFEST, 'e1'],
      [MANIFEST, 'e1'],
    ]);
    expect(await stateOf(service)).toBe('ok');
    // a changed uuid on the entity must not reuse the etag of another workspace's manifest
    reads.length = 0;
    await service.collect([
      entity('shop', { 'topologue.dev/workspace': OTHER_UUID }),
      entity('gone'),
    ]);
    expect(reads[0][1]).toBeUndefined();
    expect(await stateOf(service)).toBe('no-export');
    await service.collect([entity()]);
    expect(
      (await knex('topologue_exports').select('entity_ref')).map(
        r => r.entity_ref,
      ),
    ).toEqual(['component:default/shop']);
  });

  it('T-TOPO-COL-3 reads an entity that was never collected, once', async () => {
    const { service, reads } = await setup(shopFiles());
    await service.ensure(entity());
    await service.ensure(entity());
    expect(reads.filter(([u]) => u === MANIFEST)).toHaveLength(1);
  });

  it('T-TOPO-COL-4 fetches no picture and no source file while collecting', async () => {
    const { service, reads } = await setup(shopFiles());
    await service.collect([entity()]);
    expect(reads.map(([u]) => u)).toEqual([MANIFEST]);
  });
});

describe('ExportService search', () => {
  const found = (uuid: string, folder: string): [string, Served] => [
    `${BASE}${folder}manifest.json`,
    { text: manifestText({ uuid }) },
  ];

  it('T-TOPO-FIND-2 stores the one manifest with the uuid, wherever it is, and finds it there next time', async () => {
    const { service, reads } = await setup(
      { [`${BASE}docs/x/manifest.json`]: { text: manifestText(), etag: 'z' } },
      Object.fromEntries([
        found(OTHER_UUID, 'a/'),
        found(UUID, 'docs/x/'),
        [`${BASE}docs/x/readme.md`, { text: '# x' }],
      ]),
    );
    await service.collect([entity()]);
    expect((await service.summary(entity())).location).toBe(
      `${BASE}docs/x/manifest.json`,
    );
    reads.length = 0;
    await service.collect([entity()]);
    expect(reads[0][0]).toBe(`${BASE}docs/x/manifest.json`);
  });

  it('T-TOPO-FIND-2 says ambiguous when two have the uuid, and chooses neither', async () => {
    const { service } = await setup(
      {},
      Object.fromEntries([found(UUID, 'a/'), found(UUID, 'b/')]),
    );
    await service.collect([entity()]);
    const summary = await service.summary(entity());
    expect(summary.state).toBe('ambiguous');
    expect(summary.location).toBeUndefined();
    expect(summary.workspace).toBeUndefined();
  });

  it('T-TOPO-FIND-2 says no-export when none has the uuid, and skips files that are not manifests or cannot be read', async () => {
    const { service } = await setup(
      {},
      {
        ...Object.fromEntries([found(OTHER_UUID, 'a/')]),
        [`${BASE}b/manifest.json`]: { text: 'not json' },
        [`${BASE}c/manifest.json`]: { error: new Error('x') },
      },
    );
    await service.collect([entity()]);
    expect((await service.summary(entity())).state).toBe('no-export');
  });

  it('T-TOPO-FIND-2 does not search again for six hours, then does', async () => {
    const { service, searches, advance } = await setup({}, {});
    await service.collect([entity()]);
    await service.collect([entity()]);
    expect(searches()).toBe(1);
    advance(7 * 60 * 60 * 1000);
    await service.collect([entity()]);
    expect(searches()).toBe(2);
  });

  it('T-TOPO-FIND-5 tells a host that cannot search apart from one with nothing, and does not fail', async () => {
    const { service } = await setup(
      {},
      new Error('search is not implemented SECRET'),
    );
    await service.collect([entity()]);
    const summary = await service.summary(entity());
    expect(summary.state).toBe('no-export');
    expect(summary.message).toMatch(/cannot search/);
    expect(JSON.stringify(summary)).not.toContain('SECRET');
  });

  it('T-TOPO-FIND-5 does not search when the entity names an address outside its source', async () => {
    const { service, searches } = await setup({});
    const e = entity('shop', {
      'backstage.io/source-location': null,
      'topologue.dev/location': 'https://ci.example/shop',
    });
    await service.collect([e]);
    expect(searches()).toBe(0);
    expect((await service.summary(e)).state).toBe('no-export');
  });
});

describe('ExportService.summary and list', () => {
  it('T-TOPO-STALE-2 says current, out-of-date or unknown, and never out-of-date for an unknown', async () => {
    const files = shopFiles();
    const { service } = await setup(files, {}, { sourceCacheSeconds: 0 });
    await service.collect([entity()]);
    expect((await service.summary(entity())).source).toBe('current');
    files[`${BASE}workspace.topo`] = { text: `${SOURCE_TEXT}// edited\n` };
    expect((await service.summary(entity())).source).toBe('out-of-date');
    delete files[`${BASE}workspace.topo`];
    expect((await service.summary(entity())).source).toBe('unknown');
    files[`${BASE}workspace.topo`] = { text: SOURCE_TEXT };
    const { service: small } = await setup(
      files,
      {},
      { sourceCacheSeconds: 0, maxFileBytes: 5 },
    );
    await small.collect([entity()]);
    expect((await small.summary(entity())).source).toBe('unknown');
  });

  it('T-TOPO-STALE-2 is unknown when the manifest is not below the source, or lists too many files', async () => {
    const outside = 'https://ci.example/shop/manifest.json';
    const { service } = await setup({ [outside]: { text: manifestText() } });
    const e = entity('shop', { 'topologue.dev/location': outside });
    await service.collect([e]);
    expect((await service.summary(e)).source).toBe('unknown');
    const many = JSON.parse(manifestText());
    many.source.files = Array.from({ length: 201 }, (_, i) => ({
      path: `f${i}.topo`,
      sha256: sha256('x'),
    }));
    const { service: big, reads } = await setup({
      [MANIFEST]: { text: JSON.stringify(many) },
    });
    await big.collect([entity()]);
    expect((await big.summary(entity())).source).toBe('unknown');
    expect(reads.filter(([u]) => u.endsWith('.topo'))).toEqual([]);
  });

  it('T-TOPO-STALE-2 keeps the answer for the configured time and fetches again after it', async () => {
    const files = shopFiles();
    const { service, reads, advance } = await setup(
      files,
      {},
      { sourceCacheSeconds: 60 },
    );
    await service.collect([entity()]);
    await service.summary(entity());
    await service.summary(entity());
    const source = `${BASE}workspace.topo`;
    expect(reads.filter(([u]) => u === source)).toHaveLength(1);
    advance(61 * 1000);
    await service.summary(entity());
    expect(reads.filter(([u]) => u === source)).toHaveLength(2);
  });

  it('T-TOPO-FILE-4 summarises a list of entities without reading a file, and says when one was never collected', async () => {
    const { service, reads } = await setup(shopFiles());
    const named = (n: string) =>
      entity(n, {
        'topologue.dev/location': `${BASE}architecture/manifest.json?token=SECRET`,
      });
    await service.collect(['a', 'b'].map(named));
    reads.length = 0;
    const list = await service.summaries([named('b'), named('c'), named('a')]);
    expect(list.map(i => [i.entityRef, i.state])).toEqual([
      ['component:default/b', 'ok'],
      ['component:default/c', 'no-export'],
      ['component:default/a', 'ok'],
    ]);
    expect(list[1].message).toBe('Not collected yet');
    expect(JSON.stringify(list)).not.toContain('SECRET');
    expect(list[0].location).toBe(MANIFEST);
    expect(list[0].source).toBeUndefined();
    expect(reads).toEqual([]);
  });

  it('T-TOPO-FILE-5 shows no user information in an address', async () => {
    const at = 'https://user:SECRET@ci.example/shop/manifest.json';
    const { service } = await setup({ [at]: { text: manifestText() } });
    const e = entity('shop', { 'topologue.dev/location': at });
    await service.collect([e]);
    const summary = await service.summary(e);
    expect(summary.location).toBe('https://ci.example/shop/manifest.json');
    expect(JSON.stringify(summary)).not.toContain('SECRET');
  });
});

describe('ExportService.picture and text', () => {
  const svg = 'container-shop.svg';
  const withFile = (
    extra: Record<string, unknown>,
    files: Record<string, Served> = shopFiles(),
  ) => {
    const manifest = JSON.parse(manifestText());
    manifest.files.push(extra);
    files[MANIFEST] = { text: JSON.stringify(manifest) };
    return files;
  };

  it('T-TOPO-FILE-3 serves a picture made safe, with the data the page needs', async () => {
    const { service } = await setup(shopFiles());
    const result = await service.picture(entity(), svg);
    if (!result.ok) throw new Error('unreachable');
    expect(result.contentType).toBe('image/svg+xml');
    expect(result.disposition).toBe('inline');
    const text = result.body.toString('utf8');
    expect(text).not.toMatch(/script|alert/);
    expect(text).toContain('data-path="shop.web"');
  });

  it('T-TOPO-FILE-1 serves only a path the manifest lists, and reads nothing for another', async () => {
    const { service, reads } = await setup(shopFiles());
    await service.ensure(entity());
    reads.length = 0;
    for (const path of [
      'other.svg',
      '../secret',
      'container-shop.svg/../x',
      '',
    ]) {
      expect(await service.picture(entity(), path)).toEqual({
        ok: false,
        reason: 'not-listed',
      });
    }
    expect(reads).toEqual([]);
    const { service: none } = await setup({});
    expect(await none.picture(entity(), svg)).toEqual({
      ok: false,
      reason: 'no-export',
    });
  });

  it('T-TOPO-FILE-1 refuses a listed path that would leave the folder', async () => {
    const { service } = await setup(
      withFile({ format: 'svg', path: 'a/./b.svg', sha256: sha256('x') }),
    );
    expect(await service.picture(entity(), 'a/./b.svg')).toEqual({
      ok: false,
      reason: 'not-listed',
    });
  });

  it('T-TOPO-FILE-2 gives integrity for a file that is not the one listed, and too-large and unreadable', async () => {
    const changed = shopFiles();
    changed[`${BASE}architecture/${svg}`] = {
      text: `${PICTURE}<!-- changed -->`,
    };
    const { service } = await setup(changed);
    expect(await service.picture(entity(), svg)).toEqual({
      ok: false,
      reason: 'integrity',
    });
    const { service: big } = await setup(shopFiles(), {}, { maxFileBytes: 10 });
    expect(await big.picture(entity(), svg)).toEqual({
      ok: false,
      reason: 'too-large',
    });
    const gone = shopFiles();
    delete gone[`${BASE}architecture/${svg}`];
    const { service: missing, logger } = await setup(gone);
    expect(await missing.picture(entity(), svg)).toEqual({
      ok: false,
      reason: 'unreadable',
    });
    expect(logger.warn).toHaveBeenCalled();
  });

  it('T-TOPO-FILE-3 refuses a listed file that is not a picture once made safe', async () => {
    const files = shopFiles();
    const junk = 'not svg at all';
    files[`${BASE}architecture/${svg}`] = { text: junk };
    const manifest = JSON.parse(manifestText());
    manifest.files[0].sha256 = sha256(junk);
    files[MANIFEST] = { text: JSON.stringify(manifest) };
    const { service } = await setup(files);
    expect(await service.picture(entity(), svg)).toEqual({
      ok: false,
      reason: 'invalid',
    });
  });

  it('T-TOPO-FILE-3 shows text formats as plain text and offers anything else as a download', async () => {
    const png = Buffer.from([137, 80, 78, 71]);
    const files = withFile({
      format: 'png',
      path: 'a.png',
      sha256: sha256(png),
    });
    files[`${BASE}architecture/a.png`] = { text: png.toString('latin1') };
    const { service } = await setup(files);
    const md = await service.picture(entity(), 'architecture.md');
    expect(md).toMatchObject({
      ok: true,
      contentType: 'text/plain; charset=utf-8',
      disposition: 'inline',
    });
    const other = await service.picture(entity(), 'a.png');
    expect(other).toMatchObject({ ok: false });
  });

  it('T-TOPO-FILE-3 offers a binary file as a download', async () => {
    const data = 'binary-ish';
    const files = withFile({
      format: 'pdf',
      path: 'a.pdf',
      sha256: sha256(data),
    });
    files[`${BASE}architecture/a.pdf`] = { text: data };
    const { service } = await setup(files);
    expect(await service.picture(entity(), 'a.pdf')).toMatchObject({
      ok: true,
      contentType: 'application/octet-stream',
      disposition: 'attachment',
    });
  });

  it('T-TOPO-TEXT-1 gives the words of a picture, and says when a file is not one', async () => {
    const { service } = await setup(shopFiles());
    const result = await service.text(entity(), svg);
    expect(result).toEqual({
      ok: true,
      text: {
        title: 'Container: Shop',
        description: '',
        elements: [
          { id: 'n0', path: 'shop.web', label: 'Web. container' },
          { id: 'n1', path: 'shop.db', label: 'Db. datastore' },
        ],
        connections: [
          { from: 'shop.web', to: 'shop.db', label: 'Web to Db: reads' },
        ],
      },
    });
    expect(await service.text(entity(), 'architecture.md')).toEqual({
      ok: false,
      reason: 'not-a-picture',
    });
    expect(await service.text(entity(), 'nope.svg')).toEqual({
      ok: false,
      reason: 'not-listed',
    });
  });
});

describe('refOf', () => {
  it('names an entity as the catalog does', () => {
    expect(refOf(entity())).toBe('component:default/shop');
  });
});
