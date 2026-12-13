#!/usr/bin/env node
/*
 * yarn test:released (TST-REL-9): the consumer test (TST-REL-1) against the packages as published on npmjs.com.
 * Nothing is published. First it checks that npmjs.com serves, for every package, the version in its package.json
 * (a new version takes a few minutes to appear), then a fresh Backstage app installs them by following the guide
 * and the smoke checks run. Needs Docker and internet access. Set KEEP=1 to leave the containers running.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { smoke } from './smoke.mjs';

const REGISTRY = 'https://registry.npmjs.org';

/** Every non-private package under `plugins/`, as {name, version}. */
export function localPackages(dir = 'plugins') {
  return readdirSync(dir)
    .filter(d => existsSync(join(dir, d, 'package.json')))
    .map(d => JSON.parse(readFileSync(join(dir, d, 'package.json'), 'utf8')))
    .filter(p => !p.private)
    .map(({ name, version }) => ({ name, version }));
}

/** The `name@version` of every package that the registry does not serve. A failed lookup counts as not served. */
export async function missingFromNpm(packages, fetchFn = fetch) {
  const out = [];
  for (const { name, version } of packages) {
    try {
      const res = await fetchFn(`${REGISTRY}/${encodeURIComponent(name)}`);
      const served = res.ok && version in ((await res.json()).versions ?? {});
      if (!served) out.push(`${name}@${version}`);
    } catch {
      out.push(`${name}@${version}`);
    }
  }
  return out;
}

async function main() {
  const compose = [
    'compose',
    '-f',
    'docker/consumer/compose.yaml',
    '-f',
    'docker/consumer/compose.released.yaml',
  ];
  const docker = args => {
    const r = spawnSync('docker', args, { stdio: 'inherit' });
    if (r.status !== 0)
      throw new Error(`docker ${args.join(' ')} failed with ${r.status}`);
  };
  if (spawnSync('docker', ['info'], { stdio: 'ignore' }).status !== 0) {
    console.error(
      'yarn test:released needs Docker, and it is not running or not installed.',
    );
    process.exit(2);
  }
  const missing = await missingFromNpm(localPackages());
  if (missing.length) {
    console.error(
      `npmjs.com does not serve these yet (a new version takes a few minutes to appear):\n  ${missing.join(
        '\n  ',
      )}`,
    );
    process.exit(1);
  }
  let failed = false;
  try {
    docker([...compose, 'up', '-d', '--wait', 'postgres']);
    docker([...compose, 'up', '-d', '--build', 'app']);
    await smoke({ search: true });
    console.log(
      '\n✓ the published packages install and run in a fresh Backstage app',
    );
  } catch (e) {
    failed = true;
    console.error(`\n✗ ${e.message}`);
    spawnSync('docker', [...compose, 'logs', '--tail', '80', 'app'], {
      stdio: 'inherit',
    });
  } finally {
    if (!process.env.KEEP)
      spawnSync('docker', [...compose, 'down', '-v'], { stdio: 'inherit' });
  }
  process.exit(failed ? 1 : 0);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
