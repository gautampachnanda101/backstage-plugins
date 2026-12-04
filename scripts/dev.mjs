#!/usr/bin/env node
/*
 * Starts the demo app and backend with the TechDocs mode that suits this machine (see techdocs-mode.mjs).
 * Usage: ./yarnw dev [--techdocs=local|docker|prebuilt]
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { seedWhenReady } from './seed-demo-data.mjs';
import { chooseMode, requestedMode } from './techdocs-mode.mjs';

const has = name => {
  const probe =
    name === 'docker'
      ? spawnSync('docker', ['info'], { stdio: 'ignore' })
      : spawnSync(name, ['--version'], { stdio: 'ignore' });
  return probe.status === 0;
};

const argv = process.argv.slice(2);
const mode = chooseMode({ requested: requestedMode(argv, process.env), has });
if (mode === 'prebuilt' && !existsSync('examples/techdocs-site')) {
  console.warn(
    'TechDocs: no mkdocs or Docker found and examples/techdocs-site is missing, so Docs pages will be empty.',
  );
}
console.log(`TechDocs mode: ${mode}`);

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
