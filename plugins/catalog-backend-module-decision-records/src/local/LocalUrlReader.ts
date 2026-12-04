import { createHash } from 'crypto';
import { promises as fs } from 'fs';
import { tmpdir } from 'os';
import { dirname, join, posix, relative, resolve, sep } from 'path';
import { minimatch } from 'minimatch';
import type {
  UrlReaderService,
  UrlReaderServiceReadTreeOptions,
  UrlReaderServiceReadTreeResponse,
  UrlReaderServiceReadUrlOptions,
  UrlReaderServiceReadUrlResponse,
  UrlReaderServiceSearchOptions,
  UrlReaderServiceSearchResponse,
} from '@backstage/backend-plugin-api';
import {
  ReaderFactory,
  urlReaderFactoriesServiceRef,
} from '@backstage/backend-defaults/urlReader';
import { createServiceFactory } from '@backstage/backend-plugin-api';
import {
  InputError,
  NotAllowedError,
  NotFoundError,
  NotImplementedError,
  NotModifiedError,
} from '@backstage/errors';

const PREFIX = 'local://';
const SKIPPED = new Set(['.git', 'node_modules']);
const GLOB = /[*?{}[\]!]/;

interface Entry {
  abs: string;
  path: string;
  size: number;
  mtime: Date;
}

const sha = (parts: string[]) =>
  createHash('sha256').update(parts.join('\n')).digest('hex');
const fingerprint = (entries: Entry[]) =>
  sha(entries.map(e => `${e.path}:${e.size}:${e.mtime.getTime()}`));

/**
 * Reads `local://<owner>/<name>/<path>` URLs from the dev fixtures folder, so the catalog, todo, adr and linguist
 * plugins can run on the demo repositories with no network (SCM-LOC-3). Paths outside the root are refused.
 * @public
 */
export class LocalUrlReader implements UrlReaderService {
  private readonly root: string;

  constructor(root: string) {
    this.root = resolve(root);
  }

  private locate(rel: string): string {
    const abs = resolve(this.root, decodeURIComponent(rel));
    if (abs !== this.root && !abs.startsWith(this.root + sep)) {
      throw new NotAllowedError(`${rel} is outside the local repositories`);
    }
    return abs;
  }

  private parse(url: string): string {
    if (!url.startsWith(PREFIX)) {
      throw new InputError(`Not a local:// URL: ${url}`);
    }
    return url.slice(PREFIX.length);
  }

  private async stat(abs: string) {
    try {
      return await fs.stat(abs);
    } catch {
      throw new NotFoundError(`${relative(this.root, abs)} does not exist`);
    }
  }

  private async walk(dir: string, base = dir): Promise<Entry[]> {
    const entries: Entry[] = [];
    for (const d of await fs.readdir(dir, { withFileTypes: true })) {
      if (SKIPPED.has(d.name)) continue;
      const abs = join(dir, d.name);
      if (d.isDirectory()) {
        entries.push(...(await this.walk(abs, base)));
      } else {
        const s = await fs.stat(abs);
        entries.push({
          abs,
          path: relative(base, abs).split(sep).join(posix.sep),
          size: s.size,
          mtime: s.mtime,
        });
      }
    }
    return entries;
  }

  async readUrl(
    url: string,
    options?: UrlReaderServiceReadUrlOptions,
  ): Promise<UrlReaderServiceReadUrlResponse> {
    const abs = this.locate(this.parse(url));
    const s = await this.stat(abs);
    if (s.isDirectory()) throw new InputError(`${url} is a folder`);
    const etag = sha([abs, String(s.size), String(s.mtime.getTime())]);
    if (options?.etag === etag) throw new NotModifiedError();
    return {
      buffer: () => fs.readFile(abs),
      etag,
      lastModifiedAt: s.mtime,
    };
  }

  async readTree(
    url: string,
    options?: UrlReaderServiceReadTreeOptions,
  ): Promise<UrlReaderServiceReadTreeResponse> {
    const dir = this.locate(this.parse(url));
    if (!(await this.stat(dir)).isDirectory()) {
      throw new InputError(`${url} is not a folder`);
    }
    const all = await this.walk(dir);
    const filter = options?.filter;
    const entries = filter
      ? all.filter(e => filter(e.path, { size: e.size }))
      : all;
    const etag = fingerprint(entries);
    if (options?.etag === etag) throw new NotModifiedError();
    return {
      etag,
      files: async () =>
        entries.map(e => ({
          path: e.path,
          content: () => fs.readFile(e.abs),
          lastModifiedAt: e.mtime,
        })),
      archive: async () => {
        throw new NotImplementedError(
          'The local reader cannot produce an archive',
        );
      },
      dir: async dirOptions => {
        const target =
          dirOptions?.targetDir ?? (await fs.mkdtemp(join(tmpdir(), 'local-')));
        for (const e of entries) {
          const out = join(target, e.path);
          await fs.mkdir(dirname(out), { recursive: true });
          await fs.copyFile(e.abs, out);
        }
        return target;
      },
    };
  }

  async search(
    url: string,
    options?: UrlReaderServiceSearchOptions,
  ): Promise<UrlReaderServiceSearchResponse> {
    const segments = this.parse(url).split('/');
    const at = segments.findIndex(s => GLOB.test(s));
    const base = this.locate(
      (at < 0 ? segments : segments.slice(0, at)).join('/'),
    );
    const pattern = at < 0 ? '' : segments.slice(at).join('/');
    const found: Entry[] = [];
    try {
      const s = await fs.stat(base);
      if (at >= 0 && s.isDirectory()) {
        found.push(
          ...(await this.walk(base)).filter(e =>
            minimatch(e.path, pattern, { dot: true }),
          ),
        );
      } else if (at < 0 && s.isFile()) {
        found.push({
          abs: base,
          path: '',
          size: s.size,
          mtime: s.mtime,
        });
      }
    } catch {
      // a missing base finds nothing
    }
    const toUrl = (e: Entry) =>
      PREFIX +
      relative(this.root, e.path ? join(base, e.path) : e.abs)
        .split(sep)
        .join(posix.sep);
    const etag = sha(
      found.map(e => `${toUrl(e)}:${e.size}:${e.mtime.getTime()}`),
    );
    if (options?.etag === etag) throw new NotModifiedError();
    return {
      etag,
      files: found.map(e => ({
        url: toUrl(e),
        content: () => fs.readFile(e.abs),
        lastModifiedAt: e.mtime,
      })),
    };
  }
}

/**
 * URL reader factory for the dev fixtures. It registers nothing in production, or unless
 * `decisionRecords.dev.localRepos` is enabled with a root (SCM-LOC-1, SCM-LOC-3).
 * @public
 */
export const localReaderFactory =
  (env: string | undefined): ReaderFactory =>
  ({ config }) => {
    const root = config.getOptionalString(
      'decisionRecords.dev.localRepos.root',
    );
    const enabled = config.getOptionalBoolean(
      'decisionRecords.dev.localRepos.enabled',
    );
    if (env === 'production' || !enabled || !root) return [];
    return [
      {
        reader: new LocalUrlReader(root),
        predicate: url => url.protocol === 'local:',
      },
    ];
  };

/**
 * Backend service factory that adds the `local://` reader. Add it to the backend in development:
 * `backend.add(localUrlReaderService)`.
 * @public
 */
export const localUrlReaderService = createServiceFactory({
  service: urlReaderFactoriesServiceRef,
  deps: {},
  factory: async () => localReaderFactory(process.env.NODE_ENV),
});
