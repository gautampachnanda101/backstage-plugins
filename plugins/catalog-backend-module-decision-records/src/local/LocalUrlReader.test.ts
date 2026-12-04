import { mkdir, mkdtemp, readFile, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import {
  InputError,
  NotAllowedError,
  NotFoundError,
  NotModifiedError,
} from '@backstage/errors';
import { ServiceFactoryTester } from '@backstage/backend-test-utils';
import { urlReaderFactoriesServiceRef } from '@backstage/backend-defaults/urlReader';
import {
  LocalUrlReader,
  localReaderFactory,
  localUrlReaderService,
} from './LocalUrlReader';

let root: string;
let reader: LocalUrlReader;

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'local-reader-'));
  const repo = join(root, 'acme', 'payments-api');
  await mkdir(join(repo, 'docs', 'adr'), { recursive: true });
  await mkdir(join(repo, 'src'), { recursive: true });
  await mkdir(join(repo, '.git'), { recursive: true });
  await mkdir(join(repo, 'node_modules', 'x'), { recursive: true });
  await writeFile(join(repo, 'README.md'), '# Payments');
  await writeFile(join(repo, 'docs', 'adr', '0001-use-kafka.md'), '# Kafka');
  await writeFile(join(repo, 'docs', 'adr', '0002-use-go.md'), '# Go');
  await writeFile(join(repo, 'src', 'main.ts'), '// TODO: retry on 5xx\n');
  await writeFile(join(repo, '.git', 'HEAD'), 'ref');
  await writeFile(join(repo, 'node_modules', 'x', 'i.js'), 'x');
  reader = new LocalUrlReader(root);
});
afterAll(() => rm(root, { recursive: true, force: true }));

describe('LocalUrlReader', () => {
  it('T-SCM-LOC-4 readUrl returns the file content with a stable etag', async () => {
    const url = 'local://acme/payments-api/README.md';
    const res = await reader.readUrl(url);
    expect((await res.buffer()).toString()).toBe('# Payments');
    expect(res.etag).toMatch(/^[0-9a-f]{64}$/);
    expect((await reader.readUrl(url)).etag).toBe(res.etag);
  });

  it('readUrl throws NotModifiedError when the etag still matches, NotFoundError for a missing file, and InputError for a folder', async () => {
    const url = 'local://acme/payments-api/README.md';
    const { etag } = await reader.readUrl(url);
    await expect(reader.readUrl(url, { etag })).rejects.toBeInstanceOf(
      NotModifiedError,
    );
    await expect(
      reader.readUrl('local://acme/payments-api/nope.md'),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      reader.readUrl('local://acme/payments-api/docs'),
    ).rejects.toBeInstanceOf(InputError);
  });

  it('T-SCM-LOC-2 rejects paths outside the fixtures root and URLs of another scheme', async () => {
    await expect(
      reader.readUrl('local://acme/payments-api/../../../../etc/passwd'),
    ).rejects.toBeInstanceOf(NotAllowedError);
    await expect(
      reader.readTree('local://acme/../../..'),
    ).rejects.toBeInstanceOf(NotAllowedError);
    await expect(reader.search('local://../../**/*')).rejects.toBeInstanceOf(
      NotAllowedError,
    );
    await expect(
      reader.readUrl('https://example.com/x'),
    ).rejects.toBeInstanceOf(InputError);
  });

  it('readTree lists the files below a folder, skipping .git and node_modules, and applies the filter', async () => {
    const tree = await reader.readTree('local://acme/payments-api');
    const files = await tree.files();
    expect(files.map(f => f.path).sort()).toEqual([
      'README.md',
      'docs/adr/0001-use-kafka.md',
      'docs/adr/0002-use-go.md',
      'src/main.ts',
    ]);
    expect(
      (await files.find(f => f.path === 'README.md')!.content()).toString(),
    ).toBe('# Payments');

    const sub = await reader.readTree('local://acme/payments-api/docs/adr', {
      filter: (path, info) => path.endsWith('0002-use-go.md') && !!info?.size,
    });
    expect((await sub.files()).map(f => f.path)).toEqual(['0002-use-go.md']);
  });

  it('readTree has a stable etag, honours a matching one, and fails for a missing folder or a file', async () => {
    const first = await reader.readTree('local://acme/payments-api');
    const again = await reader.readTree('local://acme/payments-api');
    expect(again.etag).toBe(first.etag);
    await expect(
      reader.readTree('local://acme/payments-api', { etag: first.etag }),
    ).rejects.toBeInstanceOf(NotModifiedError);
    await expect(
      reader.readTree('local://acme/missing'),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      reader.readTree('local://acme/payments-api/README.md'),
    ).rejects.toBeInstanceOf(InputError);
  });

  it('readTree can write the tree to a folder (dir) and says it has no archive', async () => {
    const tree = await reader.readTree('local://acme/payments-api/docs');
    const target = await mkdtemp(join(tmpdir(), 'local-reader-out-'));
    const dir = await tree.dir({ targetDir: target });
    expect(dir).toBe(target);
    expect(await readFile(join(dir, 'adr', '0001-use-kafka.md'), 'utf8')).toBe(
      '# Kafka',
    );
    const temp = await tree.dir();
    expect(await readFile(join(temp, 'adr', '0002-use-go.md'), 'utf8')).toBe(
      '# Go',
    );
    await rm(target, { recursive: true, force: true });
    await rm(temp, { recursive: true, force: true });
    await expect(tree.archive()).rejects.toThrow(/archive/);
  });

  it('search finds files by glob, a single file by path, and nothing for a missing one', async () => {
    const found = await reader.search('local://acme/payments-api/docs/**/*.md');
    expect(found.files.map(f => f.url).sort()).toEqual([
      'local://acme/payments-api/docs/adr/0001-use-kafka.md',
      'local://acme/payments-api/docs/adr/0002-use-go.md',
    ]);
    expect((await found.files[0].content()).toString()).toMatch(/^# /);
    expect(found.etag).toMatch(/^[0-9a-f]{64}$/);

    const single = await reader.search('local://acme/payments-api/README.md');
    expect(single.files.map(f => f.url)).toEqual([
      'local://acme/payments-api/README.md',
    ]);
    const none = await reader.search('local://acme/payments-api/nope.md');
    expect(none.files).toEqual([]);
    expect(
      (await reader.search('local://acme/payments-api/README.md/**/*')).files,
    ).toEqual([]);
    expect(
      (await reader.search('local://acme/payments-api/docs')).files,
    ).toEqual([]);
    await expect(
      reader.search('local://acme/payments-api/**/*.md', { etag: found.etag }),
    ).resolves.toBeDefined();
  });

  it('search honours a matching etag', async () => {
    const first = await reader.search('local://acme/payments-api/src/*.ts');
    await expect(
      reader.search('local://acme/payments-api/src/*.ts', { etag: first.etag }),
    ).rejects.toBeInstanceOf(NotModifiedError);
  });
});

describe('localReaderFactory', () => {
  const config = (data: Record<string, unknown>) =>
    ({
      getOptionalBoolean: (k: string) =>
        k === 'decisionRecords.dev.localRepos.enabled'
          ? (data.enabled as boolean | undefined)
          : undefined,
      getOptionalString: (k: string) =>
        k === 'decisionRecords.dev.localRepos.root'
          ? (data.root as string | undefined)
          : undefined,
    } as never);

  it('T-SCM-LOC-1 registers nothing in production or when not enabled', () => {
    const make = (env: string, data: Record<string, unknown>) =>
      localReaderFactory(env)({ config: config(data) } as never);
    expect(make('production', { enabled: true, root: root })).toEqual([]);
    expect(make('development', {})).toEqual([]);
    expect(make('development', { enabled: false, root })).toEqual([]);
    expect(make('development', { enabled: true })).toEqual([]);
  });

  it('registers a reader for local:// URLs only when enabled outside production', () => {
    const [tuple, ...rest] = localReaderFactory('development')({
      config: config({ enabled: true, root }),
    } as never);
    expect(rest).toEqual([]);
    expect(tuple.predicate(new URL('local://acme/payments-api/x'))).toBe(true);
    expect(tuple.predicate(new URL('https://github.com/acme/x'))).toBe(false);
    expect(tuple.reader).toBeInstanceOf(LocalUrlReader);
  });

  it('T-SCM-LOC-5 the backend service factory provides the reader factory', async () => {
    const [factory] = await ServiceFactoryTester.from(
      localUrlReaderService,
    ).getSubject();
    expect(typeof factory).toBe('function');
    expect(localUrlReaderService.service).toBe(urlReaderFactoriesServiceRef);
  });
});
