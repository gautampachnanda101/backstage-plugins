#!/usr/bin/env node
/*
 * yarn test:consumer (TST-REL-1): build the packages, publish them to a throw-away registry, install them into a
 * fresh Backstage app in Docker by following the user guide, and check the app. Needs Docker and internet access.
 * Set KEEP=1 to leave the containers running afterwards.
 */
import { spawnSync } from 'node:child_process';
import { publishToRegistry } from './registry.mjs';
import { smoke } from './smoke.mjs';

const compose = ['compose', '-f', 'docker/consumer/compose.yaml'];
const run = (cmd, args, env = {}) => {
  const r = spawnSync(cmd, args, {
    stdio: 'inherit',
    env: { ...process.env, ...env },
  });
  if (r.status !== 0)
    throw new Error(`${cmd} ${args.join(' ')} failed with ${r.status}`);
};

if (spawnSync('docker', ['info'], { stdio: 'ignore' }).status !== 0) {
  console.error(
    'yarn test:consumer needs Docker, and it is not running or not installed.',
  );
  process.exit(2);
}

let failed = false;
try {
  run('node', ['.yarn/releases/yarn-4.19.0.cjs', 'build:all']);
  run('docker', [...compose, 'up', '-d', '--wait', 'verdaccio', 'postgres']);

  await publishToRegistry(run);

  run('docker', [...compose, 'up', '-d', '--build', 'app']);
  await smoke({ search: true });
  console.log('\n✓ the packages install and run in a fresh Backstage app');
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
