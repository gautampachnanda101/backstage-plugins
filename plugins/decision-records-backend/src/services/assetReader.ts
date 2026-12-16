import { InputError, NotFoundError } from '@backstage/errors';
import { LIMITS } from '@gpachnanda/plugin-decision-records-node';
import { promises as fs } from 'node:fs';
import { join, posix, resolve, sep } from 'node:path';
import { type BodyReaderOptions, parseSourceUrl } from './bodyReader';

/** Reads a file of the record's own repository, named relative to the record. */
export type AssetReader = (location: string, path: string) => Promise<Buffer>;

/** The only files a record can pull into what is published (BE-DIA-4). */
const ALLOWED =
  /\.(png|jpe?g|gif|webp|svg|puml|plantuml|drawio|excalidraw|likec4|c4)$/i;

/** `path` as seen from the record, or from the repository root when it starts with `/`. */
function insideRepo(record: string, path: string): string {
  const joined = path.startsWith('/')
    ? posix.normalize(path.slice(1))
    : posix.join(posix.dirname(record), path);
  if (joined === '..' || joined.startsWith('../'))
    throw new InputError('Path is outside the repository');
  return joined;
}

export function createAssetReader(o: BodyReaderOptions): AssetReader {
  const guard = (bytes: Buffer) => {
    if (bytes.length > LIMITS.diagramOutputBytes)
      throw new InputError('File is too large');
    return bytes;
  };

  return async (location, path) => {
    const src = parseSourceUrl(location);
    if (!src) throw new InputError('Not a valid source URL');
    if (!ALLOWED.test(path)) throw new InputError('File type is not allowed');
    const file = insideRepo(src.path, path);

    if (!o.local || o.local.live?.includes(`${src.owner}/${src.name}`)) {
      const url = `https://${src.host}/${src.owner}/${
        src.name
      }/blob/${encodeURIComponent(src.ref)}/${file
        .split('/')
        .map(encodeURIComponent)
        .join('/')}`;
      return guard(await (await o.urlReader.readUrl(url)).buffer());
    }
    if (src.host !== o.local.hostAlias)
      throw new InputError(`Unexpected host ${src.host}`);
    const base = resolve(join(o.local.root, src.owner, src.name));
    try {
      // the real path, so a link in the checkout cannot lead out of it
      const [realBase, real] = await Promise.all([
        fs.realpath(base),
        fs.realpath(resolve(base, file)),
      ]);
      if (!real.startsWith(realBase + sep))
        throw new InputError('Path is outside the repository');
      return guard(await fs.readFile(real));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT')
        throw new NotFoundError(`File not found: ${path}`);
      throw e;
    }
  };
}
