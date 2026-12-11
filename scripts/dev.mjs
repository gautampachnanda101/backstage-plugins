#!/usr/bin/env node
/*
 * Starts the demo app and backend with the TechDocs mode that suits this machine (see techdocs-mode.mjs).
 * Usage: ./yarnw dev [--techdocs=local|docker|prebuilt]
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { ensurePort, realDeps } from './port.mjs';
import { seedWhenReady } from './seed-demo-data.mjs';
import { chooseMode, requestedMode } from './techdocs-mode.mjs';

const has = name => {
  const probe =
    name === 'docker'
      ? spawnSync('docker', ['info'], { stdio: 'ignore' })
      : spawnSync(name, ['--version'], { stdio: 'ignore' });
  return probe.status === 0;
};

// The demo reads its repositories from .demo/repos, which `demo:prepare` creates. Run it when it is missing, so
// `./yarnw dev` shows the examples on a fresh checkout. Offline, carry on: the catalog still has its entities.
if (!existsSync('.demo/repos/acme')) {
  console.log('Preparing the demo repositories (once)…');
  const prepared = spawnSync(
    process.execPath,
    ['scripts/fetch-example-repos.mjs'],
    { stdio: 'inherit' },
  );
  const fixtures = spawnSync(
    process.execPath,
    ['scripts/build-demo-fixtures.mjs'],
    { stdio: 'inherit' },
  );
  if (prepared.status !== 0 || fixtures.status !== 0) {
    console.warn(
      'Could not prepare the demo repositories (no network?). Run ./yarnw demo:prepare when you are online.',
    );
  }
}

const argv = process.argv.slice(2);
const mode = chooseMode({ requested: requestedMode(argv, process.env), has });
if (mode === 'prebuilt' && !existsSync('examples/techdocs-site')) {
  console.warn(
    'TechDocs: no mkdocs or Docker found and examples/techdocs-site is missing, so Docs pages will be empty.',
  );
}
console.log(`TechDocs mode: ${mode}`);

// Run again safely: say what holds the app's ports and ask, rather than fail half way (CNV-APP-3).
for (const [port, what] of [
  [3000, 'the app'],
  [7007, 'the backend'],
]) {
  if (!(await ensurePort(port, what, realDeps()))) process.exit(2);
}

const configs = ['app-config.yaml', `config/techdocs-${mode}.yaml`];
if (existsSync('app-config.local.yaml')) configs.push('app-config.local.yaml');
// Absolute paths: each package runs from its own folder, so relative ones would not resolve.
const args = [
  'repo',
  'start',
  ...configs.flatMap(c => ['--config', resolve(c)]),
];
const child = spawn('backstage-cli', args, { stdio: 'inherit' });
// The demo database is in memory, so example announcements and playlists are added after every start.
seedWhenReady('http://localhost:7007');
child.on('exit', code => process.exit(code ?? 0));
