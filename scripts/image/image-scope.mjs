#!/usr/bin/env node
/*
 * Decides whether a release needs a new demo image (TST-IMG-36). The image is built from what npm serves, so a release
 * that changed only Markdown pages, and the version numbers that the release itself raises, would build the same
 * image again. The comparison is with the previous release commit, not with the push before: a code change merged
 * earlier, and waiting for this release, is in that range. Any doubt means yes.
 *
 * It writes `image=true|false` to $GITHUB_OUTPUT.
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const OURS = '@gpachnanda/';

/** Where git lives. It is looked up in these fixed folders, not along PATH. */
const GIT_LOCATIONS = [
  '/usr/bin/git',
  '/opt/homebrew/bin/git',
  '/usr/local/bin/git',
];

/** A package.json without the fields that a release changes by itself: its version, and its ranges on our packages. */
export function withoutReleaseFields(json) {
  const out = { ...json };
  delete out.version;
  for (const key of ['dependencies', 'devDependencies', 'peerDependencies']) {
    if (!out[key]) continue;
    out[key] = Object.fromEntries(
      Object.entries(out[key]).filter(([name]) => !name.startsWith(OURS)),
    );
  }
  return out;
}

const isPage = file => file.endsWith('.md');

/**
 * Whether the image must be built again. `read(ref, file)` returns the text of a file at the old or new commit, or
 * undefined when it does not exist there.
 */
export function imageNeeded(files, read) {
  for (const file of files) {
    if (isPage(file)) continue;
    if (/(^|\/)package\.json$/.test(file)) {
      try {
        const before = read('old', file);
        const after = read('new', file);
        if (
          before !== undefined &&
          after !== undefined &&
          JSON.stringify(withoutReleaseFields(JSON.parse(before))) ===
            JSON.stringify(withoutReleaseFields(JSON.parse(after)))
        )
          continue;
      } catch {
        // not readable as JSON: that is a change
      }
    }
    return true;
  }
  return false;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const gitPath = GIT_LOCATIONS.find(path => existsSync(path));
  const git = (...args) =>
    execFileSync(gitPath, args, {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    });
  let need = true;
  try {
    const releases = git(
      'log',
      '--format=%H',
      '--grep=^chore(release): version packages',
      '-n',
      '2',
    )
      .split('\n')
      .filter(Boolean);
    if (releases.length === 2) {
      const [head, previous] = releases;
      const files = git('diff', '--name-only', previous, head)
        .split('\n')
        .filter(Boolean);
      const read = (which, file) => {
        try {
          return git('show', `${which === 'old' ? previous : head}:${file}`);
        } catch {
          return undefined;
        }
      };
      need = imageNeeded(files, read);
      console.log(
        need
          ? 'The image is built: something other than pages and versions changed since the last release.'
          : 'The image is not built: only Markdown pages and version numbers changed since the last release.',
      );
    } else {
      console.log(
        'The image is built: there is no earlier release to compare with.',
      );
    }
  } catch (error) {
    console.log(
      `The image is built: the comparison failed (${error.message}).`,
    );
  }
  if (process.env.GITHUB_OUTPUT)
    appendFileSync(process.env.GITHUB_OUTPUT, `image=${need}\n`);
}
