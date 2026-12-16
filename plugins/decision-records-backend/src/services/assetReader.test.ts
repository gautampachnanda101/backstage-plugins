import { mkdtempSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAssetReader } from './assetReader';

const location =
  'url:https://github.com/acme/architecture/blob/feature%2Fx/docs/adr/0001-x.md';

describe('createAssetReader', () => {
  const live = () => {
    const readUrl = jest.fn(async (_url: string) => ({
      buffer: async () => Buffer.from('bytes'),
    }));
    return { readUrl, read: createAssetReader({ urlReader: { readUrl } }) };
  };

  it('T-BE-DIA-4 resolves a path against the record, inside the same repository and ref', async () => {
    const { read, readUrl } = live();
    await read(location, './img/a b.png');
    await read(location, '../flow.puml');
    await read(location, '/top.svg');
    expect(readUrl.mock.calls.map(c => c[0])).toEqual([
      'https://github.com/acme/architecture/blob/feature%2Fx/docs/adr/img/a%20b.png',
      'https://github.com/acme/architecture/blob/feature%2Fx/docs/flow.puml',
      'https://github.com/acme/architecture/blob/feature%2Fx/top.svg',
    ]);
  });

  it('T-BE-DIA-4 refuses a path outside the repository, another file type, and a file over 5 MB', async () => {
    const { read, readUrl } = live();
    await expect(read(location, '../../../x.png')).rejects.toThrow(/outside/);
    await expect(read(location, 'secrets.env')).rejects.toThrow(/not allowed/);
    await expect(read('https://github.com/a', 'a.png')).rejects.toThrow(
      /source URL/,
    );
    expect(readUrl).not.toHaveBeenCalled();
    const big = createAssetReader({
      urlReader: {
        readUrl: async () => ({
          buffer: async () => Buffer.alloc(5_242_881),
        }),
      },
    });
    await expect(big(location, 'a.png')).rejects.toThrow(/too large/);
  });

  it('T-BE-DIA-4 reads from a local checkout in development, and follows no link out of it', async () => {
    const root = mkdtempSync(join(tmpdir(), 'assets-'));
    const repo = join(root, 'acme/architecture');
    mkdirSync(join(repo, 'docs/adr'), { recursive: true });
    writeFileSync(join(repo, 'docs/adr/a.png'), 'local');
    writeFileSync(join(root, 'outside.png'), 'secret');
    symlinkSync(join(root, 'outside.png'), join(repo, 'docs/adr/link.png'));
    const read = createAssetReader({
      urlReader: {} as never,
      local: { root, hostAlias: 'github.com' },
    });
    expect((await read(location, 'a.png')).toString()).toBe('local');
    await expect(read(location, 'link.png')).rejects.toThrow(/outside/);
    await expect(read(location, 'gone.png')).rejects.toThrow(/not found/);
    await expect(read(location, 'a.png/b.png')).rejects.toThrow(/ENOTDIR/);
    await expect(
      read('https://other.example/acme/architecture/blob/main/x.md', 'a.png'),
    ).rejects.toThrow(/host/);
  });

  it('reads a repository listed as live through the URL reader in development', async () => {
    const readUrl = jest.fn(async () => ({
      buffer: async () => Buffer.from('live'),
    }));
    const read = createAssetReader({
      urlReader: { readUrl },
      local: {
        root: '/nonexistent',
        hostAlias: 'github.com',
        live: ['acme/architecture'],
      },
    });
    expect((await read(location, 'a.png')).toString()).toBe('live');
  });
});
