import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';

/**
 * The files of the TechDocs site for one demo repository, keyed by their path inside that repository.
 * The sources live in examples/docs/<name>; they are placed at docs/<name>, where the catalog's
 * `dir:./docs/<name>` finds them because TechDocs resolves `dir:` against the source location.
 */
export function docsFiles(name, base = 'examples/docs') {
  const root = join(base, name);
  if (!existsSync(root)) return {};
  const files = {};
  const walk = (dir, rel) => {
    for (const d of readdirSync(dir, { withFileTypes: true })) {
      const path = posix.join(rel, d.name);
      if (d.isDirectory()) walk(join(dir, d.name), path);
      else files[path] = readFileSync(join(dir, d.name), 'utf8');
    }
  };
  walk(root, posix.join('docs', name));
  return files;
}
