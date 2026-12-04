import { InputError, NotFoundError } from '@backstage/errors';
import { promises as fs } from 'node:fs';
import { join, resolve, sep } from 'node:path';

const MAX_BYTES = 1_000_000;

export interface SourceUrl {
  host: string;
  owner: string;
  name: string;
  ref: string;
  path: string;
}

/** Splits `https://host/owner/name/blob/ref/path` (with or without a `url:` prefix). */
export function parseSourceUrl(location: string): SourceUrl | undefined {
  try {
    const u = new URL(location.replace(/^url:/, ''));
    const m = /^\/([^/]+)\/([^/]+)\/blob\/([^/]+)\/(.+)$/.exec(u.pathname);
    return m
      ? {
          host: u.hostname,
          owner: m[1],
          name: m[2],
          ref: decodeURIComponent(m[3]),
          path: decodeURIComponent(m[4]),
        }
      : undefined;
  } catch {
    return undefined;
  }
}

export interface BodyReaderOptions {
  urlReader: { readUrl(url: string): Promise<{ buffer(): Promise<Buffer> }> };
  /** Development only: serve files from `<root>/<owner>/<name>` checkouts that pretend to live on `hostAlias`. */
  local?: { root: string; hostAlias: string; live?: string[] };
}

/** Reads the markdown of a record from its source location, through Backstage's integrations (ADR021). */
export function createBodyReader(
  o: BodyReaderOptions,
): (location: string) => Promise<string> {
  const guard = (bytes: Buffer) => {
    if (bytes.length > MAX_BYTES)
      throw new InputError('Record is too large to display');
    return bytes.toString('utf8');
  };

  const readLive = async (location: string) =>
    guard(
      await (await o.urlReader.readUrl(location.replace(/^url:/, ''))).buffer(),
    );

  return async location => {
    if (!o.local) return readLive(location);

    const src = parseSourceUrl(location);
    if (!src) throw new InputError('Not a valid source URL');
    // a repository listed under `dev.localRepos.live` is read from the real provider (SCM-LOC-6)
    if (o.local.live?.includes(`${src.owner}/${src.name}`))
      return readLive(location);
    if (src.host !== o.local.hostAlias)
      throw new InputError(`Unexpected host ${src.host}`);
    const base = resolve(join(o.local.root, src.owner, src.name));
    const file = resolve(base, src.path);
    if (!file.startsWith(base + sep))
      throw new InputError('Path is outside the repository');
    try {
      return guard(await fs.readFile(file));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT')
        throw new NotFoundError(`File not found: ${src.path}`);
      throw e;
    }
  };
}
