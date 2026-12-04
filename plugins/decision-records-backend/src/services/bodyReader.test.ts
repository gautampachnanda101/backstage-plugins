import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createBodyReader, parseSourceUrl } from './bodyReader';

describe('parseSourceUrl', () => {
  it('splits GitHub-style blob URLs into host, owner, name, ref and path', () => {
    expect(
      parseSourceUrl(
        'url:https://github.com/acme/architecture/blob/main/docs/adr/0001-x.md',
      ),
    ).toEqual({
      host: 'github.com',
      owner: 'acme',
      name: 'architecture',
      ref: 'main',
      path: 'docs/adr/0001-x.md',
    });
    expect(
      parseSourceUrl('https://github.com/a/b/blob/feature%2Fx/p/q.md')?.path,
    ).toBe('p/q.md');
  });
  it('rejects anything that is not a blob URL', () => {
    expect(parseSourceUrl('https://github.com/a/b')).toBeUndefined();
    expect(parseSourceUrl('not a url')).toBeUndefined();
  });
});

describe('createBodyReader', () => {
  const url =
    'https://github.com/acme/architecture/blob/main/docs/adr/0001-x.md';

  it('reads through the URL reader in production mode', async () => {
    const urlReader = {
      readUrl: jest.fn(async () => ({
        buffer: async () => Buffer.from('# hello'),
      })),
    };
    const read = createBodyReader({ urlReader: urlReader as any });
    expect(await read(url)).toBe('# hello');
    expect(urlReader.readUrl).toHaveBeenCalledWith(url);
  });

  it('reads from a local checkout in development mode and refuses to leave the root', async () => {
    const root = mkdtempSync(join(tmpdir(), 'bodies-'));
    mkdirSync(join(root, 'acme/architecture/docs/adr'), { recursive: true });
    writeFileSync(
      join(root, 'acme/architecture/docs/adr/0001-x.md'),
      '# local',
    );
    const read = createBodyReader({
      urlReader: {} as any,
      local: { root, hostAlias: 'github.com' },
    });
    expect(await read(url)).toBe('# local');
    await expect(
      read(
        'https://github.com/acme/architecture/blob/main/..%2F..%2F..%2F..%2Fetc%2Fpasswd',
      ),
    ).rejects.toThrow(/outside/);
    await expect(
      read('https://github.com/acme/architecture/blob/main/missing.md'),
    ).rejects.toThrow(/not found/);
    await expect(
      read('https://github.com/acme/architecture/blob/main/docs'),
    ).rejects.toThrow(/EISDIR/);
    await expect(
      read(
        'https://elsewhere.example/acme/architecture/blob/main/docs/adr/0001-x.md',
      ),
    ).rejects.toThrow(/host/);
    await expect(read('https://github.com/acme')).rejects.toThrow(/source URL/);
  });

  it('T-SCM-LOC-4 reads a repository listed as live through the URL reader, even in development mode', async () => {
    const urlReader = {
      readUrl: jest.fn(async () => ({
        buffer: async () => Buffer.from('# live'),
      })),
    };
    const read = createBodyReader({
      urlReader: urlReader as any,
      local: {
        root: '/nonexistent',
        hostAlias: 'github.com',
        live: ['acme/architecture'],
      },
    });
    expect(await read(url)).toBe('# live');
    expect(urlReader.readUrl).toHaveBeenCalledWith(url);
    // another repository on the same host is still read from a folder
    await expect(
      read('https://github.com/acme/other/blob/main/docs/adr/0001-x.md'),
    ).rejects.toThrow(/not found/);
  });

  it('refuses oversized content', async () => {
    const urlReader = {
      readUrl: async () => ({
        buffer: async () => Buffer.alloc(1_100_000, 'a'),
      }),
    };
    await expect(
      createBodyReader({ urlReader: urlReader as any })(url),
    ).rejects.toThrow(/too large/);
  });
});
