#!/usr/bin/env node
/*
 * Publishes the tarballs that the pack job built (CNV-REL-1). It runs in the one job that holds the npm identity, so it
 * installs nothing and runs no dependency code: it only reads each tarball and calls `npm publish` on it.
 *
 *   node scripts/publish-packs.mjs <folder with the .tgz files>
 *
 * Every package is checked with a dry run before any is published, so a bad package stops the release before it starts
 * rather than half way. A version that npm already serves is skipped, so the release can be run again after a failure.
 */
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dirArg } from './lib/args.mjs';

const REGISTRY = process.env.RELEASE_REGISTRY ?? 'https://registry.npmjs.org';
const COMMON = [
  '--ignore-scripts',
  '--access',
  'public',
  '--registry',
  REGISTRY,
];

/** `packs` are `{file, name, version}`. Returns what was published and what was skipped. */
export async function publishPacks(
  packs,
  { isServed, run, log = console.log },
) {
  if (!packs.length) throw new Error('There is no package to publish.');
  const todo = [];
  const skipped = [];
  for (const p of packs) {
    const id = `${p.name}@${p.version}`;
    if (await isServed(p)) {
      log(`skip     ${id} (npm already serves it)`);
      skipped.push(id);
    } else todo.push(p);
  }
  for (const p of todo) await run(['publish', p.file, '--dry-run', ...COMMON]);
  const published = [];
  for (const p of todo) {
    await run([
      'publish',
      p.file,
      '--provenance',
      '--loglevel',
      'verbose',
      ...COMMON,
    ]);
    log(`publish  ${p.name}@${p.version}`);
    published.push(`${p.name}@${p.version}`);
  }
  return { published, skipped };
}

const readPack = file => {
  const json = JSON.parse(
    execFileSync('tar', ['-xzOf', file, 'package/package.json'], {
      encoding: 'utf8',
    }),
  );
  return { file, name: json.name, version: json.version };
};

const isServed = async p => {
  try {
    const res = await fetch(
      `${REGISTRY}/${encodeURIComponent(p.name)}/${p.version}`,
    );
    return res.status === 200;
  } catch {
    return false; // not known to be there: the publish will say
  }
};

const run = async args => {
  execFileSync('npm', args, { stdio: 'inherit' });
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const dir = dirArg(process.argv[2]);
    // the tarballs are in RUNNER_TEMP in CI, and in the working folder when this is run by hand
    const base = resolve(process.env.RUNNER_TEMP ?? process.cwd());
    if (dir !== base && !dir.startsWith(base + sep))
      throw new Error(`The folder must be inside ${base}, not ${dir}.`);
    const files = readdirSync(dir)
      .filter(f => f.endsWith('.tgz'))
      .sort()
      .map(f => join(dir, f));
    await publishPacks(files.map(readPack), { isServed, run });
  } catch (e) {
    console.error(`publish-packs: ${e.message}`);
    process.exitCode = 1;
  }
}
