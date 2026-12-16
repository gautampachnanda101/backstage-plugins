#!/usr/bin/env node
/*
 * Runs inside the consumer container (TST-REL-2). Creates a fresh Backstage app at the release named in
 * backstage.json, then installs and configures the plugins by running only the steps of docs/user-guide/install.md.
 * Usage: node scripts/consumer/make-app.mjs /app
 */
import { spawnSync } from 'node:child_process';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, sep } from 'node:path';
import { dirArg, releaseVersion } from '../lib/args.mjs';
import { pinCli } from './pins.mjs';
import {
  applyEdit,
  dropOwnPackages,
  extraGuides,
  extractSteps,
  registryRc,
} from './steps.mjs';

const appDir = dirArg(process.argv[2], '/app');
// the app is built in the container's /app, or in the temporary folder when this is run by hand; nowhere else
if (
  !['/app', tmpdir()].some(
    root => appDir === root || appDir.startsWith(root + sep),
  )
) {
  console.error(
    `make-app: the folder must be inside /app or ${tmpdir()}, not ${appDir}.`,
  );
  process.exit(1);
}
// Set while the packages are only on the throw-away registry; unset once they are on npmjs.com
const registry = process.env.CONSUMER_REGISTRY;

const run = (cmd, args, opts = {}) => {
  const r = spawnSync(cmd, args, { stdio: 'inherit', ...opts });
  if (r.status !== 0)
    throw new Error(`${cmd} ${args.join(' ')} failed with ${r.status}`);
};

const { version } = JSON.parse(
  readFileSync(new URL('../../backstage.json', import.meta.url), 'utf8'),
);
releaseVersion(version);
const manifest = await (
  await fetch(
    `https://versions.backstage.io/v1/releases/${version}/manifest.json`,
  )
).json();
const createAppVersion = manifest.packages.find(
  p => p.name === '@backstage/create-app',
)?.version;
if (!createAppVersion)
  throw new Error(
    `Backstage ${version} has no create-app version in its release manifest`,
  );
// the manifest comes over the network and the value becomes a package spec for npx
const createApp = releaseVersion(createAppVersion);
console.log(
  `Backstage ${version}: creating the app with @backstage/create-app@${createApp}`,
);

mkdirSync(dirname(appDir), { recursive: true });
run(
  'npx',
  [
    '--yes',
    `@backstage/create-app@${createApp}`,
    '--path',
    appDir,
    '--skip-install',
  ],
  {
    input: 'app\n',
    stdio: ['pipe', 'inherit', 'inherit'],
  },
);

// Hold the CLI at the release, whatever newer releases exist (TST-REL-16). Working inside the app keeps the file's
// name a constant, so no argument reaches a file path here.
process.chdir(appDir);
writeFileSync(
  'package.json',
  JSON.stringify(
    pinCli(JSON.parse(readFileSync('package.json', 'utf8')), manifest),
    null,
    2,
  ),
);

// Before a release our packages come from the throw-away registry; everything else comes from the default one
if (registry) {
  const rc = join(appDir, '.yarnrc.yml');
  writeFileSync(rc, registryRc(readFileSync(rc, 'utf8'), registry));
}
if (registry) {
  // The Yarn cache may be kept between runs; our own packages must come from this run's registry, never from it
  const cache = spawnSync('yarn', ['config', 'get', 'cacheFolder'], {
    cwd: appDir,
    encoding: 'utf8',
  }).stdout.trim();
  const dropped = dropOwnPackages(cache);
  console.log(`Yarn cache: dropped ${dropped.length} of our own packages`);
}
run('yarn', ['install'], { cwd: appDir });

function runGuide(guide) {
  for (const [i, step] of extractSteps(
    readFileSync(new URL(`../../${guide}`, import.meta.url), 'utf8'),
  ).entries()) {
    if (step.type === 'sh') {
      console.log(`\n--- guide step ${i + 1}: ${step.code.split('\n')[0]}`);
      run('sh', ['-ec', step.code], { cwd: appDir });
    } else {
      console.log(`\n--- guide step ${i + 1}: edit ${step.file}`);
      const file = join(appDir, step.file);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(
        file,
        applyEdit(
          existsSync(file) ? readFileSync(file, 'utf8') : undefined,
          step,
        ),
      );
    }
  }
}

const guides = [
  'docs/user-guide/install.md',
  ...extraGuides(process.env.CONSUMER_EXTRAS),
];
for (const guide of guides) {
  console.log(`\n=== ${guide}`);
  runGuide(guide);
}
console.log('\nThe app is ready.');
