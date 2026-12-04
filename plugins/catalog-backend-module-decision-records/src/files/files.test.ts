import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { RepoRef } from '@backstage-community/plugin-decision-records-node';
import { LocalRepoFiles } from './LocalRepoFiles';
import { UrlReaderRepoFiles } from './UrlReaderRepoFiles';

const repo: RepoRef = {
  scm: 'github',
  host: 'github.com',
  owner: 'acme',
  name: 'architecture',
  defaultBranch: 'main',
};

describe('LocalRepoFiles', () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'dr-files-'));
    const dir = join(root, 'acme', 'architecture');
    mkdirSync(join(dir, 'docs', 'adr', 'nested'), { recursive: true });
    mkdirSync(join(dir, '.git'), { recursive: true });
    mkdirSync(join(dir, 'node_modules', 'x'), { recursive: true });
    writeFileSync(join(dir, 'docs', 'adr', '0001-a.md'), '# A');
    writeFileSync(join(dir, 'docs', 'adr', 'nested', '0002-b.md'), '# B');
    writeFileSync(join(dir, 'docs', 'adr', 'notes.txt'), 'n');
    writeFileSync(join(dir, '.git', 'x.md'), 'hidden');
    writeFileSync(join(dir, 'node_modules', 'x', 'y.md'), 'dep');
    writeFileSync(join(dir, 'README.md'), 'readme');
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('T-CAT-DISC-5 lists markdown files recursively under a directory, skipping .git and node_modules', async () => {
    const files = new LocalRepoFiles(root);
    expect(await files.listMarkdown(repo, 'docs/adr')).toEqual([
      'docs/adr/0001-a.md',
      'docs/adr/nested/0002-b.md',
    ]);
    expect((await files.listMarkdown(repo, '')).sort()).toEqual([
      'README.md',
      'docs/adr/0001-a.md',
      'docs/adr/nested/0002-b.md',
    ]);
  });

  it('T-CAT-DISC-5 returns an empty list for a missing directory or repo', async () => {
    const files = new LocalRepoFiles(root);
    expect(await files.listMarkdown(repo, 'nope')).toEqual([]);
    expect(
      await files.listMarkdown({ ...repo, name: 'ghost' }, 'docs'),
    ).toEqual([]);
  });

  it('T-CAT-DISC-5 reads text files and returns undefined when missing', async () => {
    const files = new LocalRepoFiles(root);
    expect(await files.readText(repo, 'docs/adr/0001-a.md')).toBe('# A');
    expect(await files.readText(repo, 'docs/adr/missing.md')).toBeUndefined();
  });

  it('T-CAT-DISC-5 refuses paths that escape the repo root', async () => {
    const files = new LocalRepoFiles(root);
    expect(await files.readText(repo, '../../../etc/passwd')).toBeUndefined();
    expect(await files.listMarkdown(repo, '../..')).toEqual([]);
  });

  it('T-CAT-DISC-5 the ref is the default branch, or "main"', () => {
    const files = new LocalRepoFiles(root);
    expect(files.ref(repo)).toBe('main');
    expect(files.ref({ ...repo, defaultBranch: 'master' })).toBe('master');
    expect(files.ref({ ...repo, defaultBranch: undefined })).toBe('main');
  });
});

describe('UrlReaderRepoFiles', () => {
  const calls: string[] = [];
  const reader = {
    readUrl: jest.fn(async (url: string) => {
      calls.push(`read ${url}`);
      if (url.endsWith('missing.md'))
        throw Object.assign(new Error('nf'), { name: 'NotFoundError' });
      if (url.endsWith('boom.md')) throw new Error('network down');
      return { buffer: async () => Buffer.from('# hi') };
    }),
    search: jest.fn(async (url: string) => {
      calls.push(`search ${url}`);
      return {
        files: [
          {
            url: 'https://github.com/acme/architecture/blob/main/docs/adr/0001-a.md',
          },
          {
            url: 'https://github.com/acme/architecture/blob/main/docs/adr/pic.png',
          },
          {
            url: 'https://github.com/acme/architecture/blob/main/docs/adr/dir%20x/0002-b.md',
          },
        ],
        etag: 'e',
      };
    }),
  };
  const files = new UrlReaderRepoFiles(reader as any);

  it('T-CAT-DISC-5 reads a file through the UrlReader and maps NotFoundError to undefined', async () => {
    expect(await files.readText(repo, 'docs/adr/0001-a.md')).toBe('# hi');
    expect(calls).toContain(
      'read https://github.com/acme/architecture/blob/main/docs/adr/0001-a.md',
    );
    expect(await files.readText(repo, 'docs/adr/missing.md')).toBeUndefined();
    await expect(files.readText(repo, 'docs/adr/boom.md')).rejects.toThrow(
      'network down',
    );
  });

  it('T-CAT-DISC-5 lists markdown files through search(), as repo-relative decoded paths', async () => {
    expect(await files.listMarkdown(repo, 'docs/adr')).toEqual([
      'docs/adr/0001-a.md',
      'docs/adr/dir x/0002-b.md',
    ]);
    expect(calls).toContain(
      'search https://github.com/acme/architecture/blob/main/docs/adr/**/*.md',
    );
    await files.listMarkdown(repo, '');
    expect(calls).toContain(
      'search https://github.com/acme/architecture/blob/main/**/*.md',
    );
  });

  it('T-CAT-DISC-5 the ref is the default branch, or "main"', () => {
    expect(files.ref(repo)).toBe('main');
    expect(files.ref({ ...repo, defaultBranch: 'trunk' })).toBe('trunk');
    expect(files.ref({ ...repo, defaultBranch: undefined })).toBe('main');
  });
});
