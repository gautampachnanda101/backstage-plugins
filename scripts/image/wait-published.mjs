#!/usr/bin/env node
/*
 * Waits until npm lists every package at the version in this checkout (TST-IMG-35). The image is built from the
 * registry, and npm can take a minute to list what the release has just published, so an image job that starts at
 * once can fail to find a package that exists. Nothing is published or changed here: it only reads.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');

/** The packages this checkout publishes: every plugin that is not private. */
export function publishedPackages() {
  return readdirSync(join(root, 'plugins'))
    .filter(f => existsSync(join(root, 'plugins', f, 'package.json')))
    .map(f =>
      JSON.parse(
        readFileSync(join(root, 'plugins', f, 'package.json'), 'utf8'),
      ),
    )
    .filter(p => !p.private)
    .map(({ name, version }) => ({ name, version }));
}

async function listed(name, version) {
  const res = await fetch(
    `https://registry.npmjs.org/${encodeURIComponent(name)}/${version}`,
  );
  return res.ok;
}

export async function missingPackages(pkgs, lookup = listed) {
  const missing = [];
  for (const { name, version } of pkgs)
    if (!(await lookup(name, version))) missing.push(`${name}@${version}`);
  return missing;
}

export async function waitUntilPublished(
  pkgs,
  {
    lookup = listed,
    sleep = ms => new Promise(r => setTimeout(r, ms)),
    attempts = 20,
  } = {},
) {
  let missing = [];
  for (let i = 0; i < attempts; i++) {
    missing = await missingPackages(pkgs, lookup);
    if (missing.length === 0) return [];
    if (i < attempts - 1) await sleep(15000);
  }
  return missing;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const missing = await waitUntilPublished(publishedPackages());
  if (missing.length > 0) {
    console.error(`npm does not list these yet: ${missing.join(', ')}`);
    process.exit(1);
  }
  console.log('npm lists every package at this version.');
}
