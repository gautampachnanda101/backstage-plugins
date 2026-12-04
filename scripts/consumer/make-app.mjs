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
import { dirname, join, resolve } from 'node:path';
import { applyEdit, extraGuides, extractSteps } from './steps.mjs';

const appDir = resolve(process.argv[2] ?? '/app');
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
const manifest = await (
  await fetch(
    `https://versions.backstage.io/v1/releases/${version}/manifest.json`,
  )
).json();
const createApp = manifest.packages.find(
  p => p.name === '@backstage/create-app',
)?.version;
if (!createApp)
  throw new Error(
    `Backstage ${version} has no create-app version in its release manifest`,
  );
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

// Before a release our packages come from the throw-away registry; everything else comes from the default one
if (registry) {
  const host = new URL(registry).hostname;
  const rc = join(appDir, '.yarnrc.yml');
  // The stock file may already set a minimum package age. Packages published seconds ago are younger than that,
  // so it is lowered for this pre-release run only; a release from npmjs.com leaves the stock value alone.
  const stock = readFileSync(rc, 'utf8');
  const lowered = /^npmMinimalAgeGate:/m.test(stock)
    ? stock.replace(/^npmMinimalAgeGate:.*$/m, 'npmMinimalAgeGate: 0')
    : `${stock}\nnpmMinimalAgeGate: 0\n`;
  writeFileSync(
    rc,
    `${lowered}\nunsafeHttpWhitelist:\n  - ${host}\nnpmScopes:\n  gautampachnanda101:\n    npmRegistryServer: "${registry}"\n`,
  );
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
