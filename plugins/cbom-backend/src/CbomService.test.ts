import { TestDatabases, mockServices } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import { NotFoundError, NotModifiedError } from '@backstage/errors';
import { resolve } from 'node:path';
import { CbomService } from './CbomService';
import { cbomSettingsFromConfig } from './config';
import { cbom, component } from './testEntities';

const databases = TestDatabases.create({ ids: ['SQLITE_3'] });

interface File {
  text?: string;
  etag?: string;
  error?: Error;
}

async function setup(files: Record<string, File>, config: object = {}) {
  const knex = await databases.init('SQLITE_3');
  await knex.migrate.latest({
    directory: resolve(__dirname, '../migrations'),
  });
  const reads: Array<[string, string | undefined]> = [];
  const service = (over: object = config) =>
    new CbomService({
      knex,
      logger: mockServices.logger.mock(),
      settings: cbomSettingsFromConfig(new ConfigReader({ cbom: over })),
      urlReader: {
        readUrl: async (url: string, options?: { etag?: string }) => {
          reads.push([url, options?.etag]);
          const file = files[url];
          if (!file) throw new NotFoundError('no file');
          if (file.error) throw file.error;
          if (options?.etag && options.etag === file.etag) {
            throw new NotModifiedError();
          }
          return {
            buffer: async () => Buffer.from(file.text ?? ''),
            etag: file.etag,
          };
        },
      },
    });
  return { service, reads, knex };
}

describe('CbomService.collect', () => {
  it('T-CBOM-COL-1 reads the default path and the annotation, and records every state', async () => {
    const files: Record<string, File> = {
      'local://acme/a/cbom.json': { text: cbom('RSA-2048', 'AES-256') },
      'local://acme/b/security/crypto.json': { text: cbom('MD5') },
      'https://ci.acme.io/c.json?token=SECRET': { text: cbom('AES-256') },
      'local://acme/d/cbom.json': { text: '{"bomFormat":"SPDX"}' },
      'local://acme/e/cbom.json': { text: 'not json SECRET' },
      'local://acme/f/cbom.json': { error: new Error('token SECRET') },
      'local://acme/g/cbom.json': { text: cbom('x'.repeat(400)) },
    };
    const { service } = await setup(files);
    const cboms = service({ maxBytes: 350 });
    await cboms.collect([
      component('a'),
      component('b', { location: 'security/crypto.json' }),
      component('c', { location: 'https://ci.acme.io/c.json?token=SECRET' }),
      component('d'),
      component('e'),
      component('f'),
      component('g'),
      component('h'),
      component('i', { source: null }),
      component('j', { source: 'url:not a url' }),
    ]);
    const all = await cboms.summaries();
    expect(all.map(s => [s.entityRef.split('/')[1], s.state])).toEqual([
      ['a', 'ok'],
      ['b', 'ok'],
      ['c', 'ok'],
      ['d', 'invalid'],
      ['e', 'invalid'],
      ['f', 'error'],
      ['g', 'invalid'],
      ['h', 'missing'],
      ['i', 'missing'],
      ['j', 'missing'],
    ]);
    expect(all[0]).toMatchObject({
      total: 2,
      specVersion: '1.6',
      counts: { 'quantum-vulnerable': 1, acceptable: 1 },
      sourceUrl: 'local://acme/a/cbom.json',
    });
    expect(all[2].sourceUrl).toBe('https://ci.acme.io/c.json');
    expect(JSON.stringify(all)).not.toContain('SECRET');
  });

  it('T-CBOM-COL-3 reads an unchanged file once, again after a rule change, and forgets gone components', async () => {
    const files: Record<string, File> = {
      'local://acme/a/cbom.json': { text: cbom('RSA-2048'), etag: 'v1' },
    };
    const { service, reads, knex } = await setup(files);
    const cboms = service();
    await cboms.collect([component('a'), component('b')]);
    await cboms.collect([component('a')]);
    expect(reads.at(-1)).toEqual(['local://acme/a/cbom.json', 'v1']);
    expect(await cboms.summaries()).toHaveLength(1);
    expect((await knex('cbom_components').select())[0].state).toBe('ok');

    // the same file, judged by other rules
    const stricter = service({ rules: [] });
    await stricter.collect([component('a')]);
    expect(reads.at(-1)).toEqual(['local://acme/a/cbom.json', undefined]);
    expect((await stricter.summaries())[0].counts).toEqual({
      'not-assessed': 1,
    });

    // a read that fails keeps what was read before
    files['local://acme/a/cbom.json'] = { error: new Error('down') };
    await stricter.collect([component('a')]);
    expect((await stricter.summaries())[0]).toMatchObject({
      state: 'error',
      total: 1,
      message: 'The file could not be read',
    });
  });

  it('T-CBOM-COL-4 does not follow a relative path out of the source location', async () => {
    const { service, reads } = await setup({});
    const cboms = service();
    await cboms.collect([
      component('a', { location: '../other/cbom.json' }),
      component('b', { location: '/cbom.json', source: null }),
    ]);
    expect(reads).toEqual([]);
    expect((await cboms.summaries()).map(s => s.state)).toEqual([
      'missing',
      'missing',
    ]);
  });
});

describe('CbomService.ensure', () => {
  it('T-CBOM-COL-5 reads a component that was never collected, and only that once', async () => {
    const { service, reads } = await setup({
      'local://acme/a/cbom.json': { text: cbom('MD5') },
    });
    const cboms = service();
    await cboms.ensure(component('a'));
    await cboms.ensure(component('a'));
    expect(reads).toHaveLength(1);
    expect(await cboms.summary('component:default/a')).toMatchObject({
      state: 'ok',
      total: 1,
    });
  });
});

describe('CbomService.file', () => {
  it('gives the file only when it is there, readable and not too large', async () => {
    const { service } = await setup({
      'local://acme/a/cbom.json': { text: cbom('MD5') },
      'local://acme/b/cbom.json': { error: new Error('down') },
    });
    const cboms = service();
    expect(String(await cboms.file(component('a')))).toContain('MD5');
    expect(await cboms.file(component('b'))).toBeUndefined();
    expect(await cboms.file(component('c', { source: null }))).toBeUndefined();
    expect(
      await service({ maxBytes: 10 }).file(component('a')),
    ).toBeUndefined();
  });
});

describe('CbomService.usersOf', () => {
  it('names every component with the asset, in order and whatever the case', async () => {
    const { service } = await setup({
      'local://acme/a/cbom.json': { text: cbom('MD5') },
      'local://acme/b/cbom.json': { text: cbom('md5') },
    });
    const cboms = service();
    await cboms.collect([component('b'), component('a')]);
    expect(
      await cboms.usersOf('Md5', [
        'component:default/b',
        'component:default/a',
      ]),
    ).toEqual(['component:default/a', 'component:default/b']);
  });
});

describe('CbomService edges', () => {
  it('copes with no annotations, no etag, no version and equal statuses', async () => {
    const { service } = await setup({
      'local://acme/a/cbom.json': {
        text: JSON.stringify({
          bomFormat: 'CycloneDX',
          components: ['AES-256', 'AES-192'].map(name => ({
            type: 'cryptographic-asset',
            name,
          })),
        }),
      },
    });
    const cboms = service();
    const bare = { ...component('z'), metadata: { name: 'z' } };
    await cboms.collect([component('a'), bare]);
    await cboms.collect([component('a'), bare]);
    const ref = 'component:default/a';
    expect((await cboms.summary(ref)).specVersion).toBeUndefined();
    expect((await cboms.assets(ref, {})).items.map(a => a.name)).toEqual([
      'AES-192',
      'AES-256',
    ]);
    expect((await cboms.summary('component:default/z')).state).toBe('missing');
  });
});

describe('CbomService queries', () => {
  async function collected() {
    const { service } = await setup({
      'local://acme/a/cbom.json': {
        text: cbom('AES-256', 'RSA-2048', 'MD5', 'Skipjack'),
      },
    });
    const cboms = service();
    await cboms.collect([component('a')]);
    return cboms;
  }

  it('T-CBOM-API-2 filters and pages assets, worst first', async () => {
    const cboms = await collected();
    const ref = 'component:default/a';
    const all = await cboms.assets(ref, {});
    expect(all.items.map(a => a.name)).toEqual([
      'MD5',
      'RSA-2048',
      'Skipjack',
      'AES-256',
    ]);
    expect(await cboms.assets(ref, { offset: 1, limit: 1 })).toMatchObject({
      total: 4,
      items: [{ name: 'RSA-2048' }],
    });
    expect((await cboms.assets(ref, { status: 'deprecated' })).total).toBe(1);
    expect((await cboms.assets(ref, { type: 'protocol' })).total).toBe(0);
    expect((await cboms.assets(ref, { q: 'aes' })).total).toBe(1);
    expect(await cboms.asset(ref, all.items[0].id)).toMatchObject({
      name: 'MD5',
      status: 'deprecated',
    });
    expect(await cboms.asset(ref, 'nope')).toBeUndefined();
    expect(await cboms.assets('component:default/z', {})).toEqual({
      items: [],
      total: 0,
    });
    expect(await cboms.summary('component:default/z')).toMatchObject({
      state: 'missing',
      total: 0,
      counts: {},
    });
  });
});
