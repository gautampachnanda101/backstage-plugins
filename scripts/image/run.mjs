#!/usr/bin/env node
/*
 * yarn docker:build | docker:demo | docker:down (TST-IMG-1, TST-IMG-2, TST-IMG-4).
 *   build  builds the stock Backstage image with our plugins in it
 *   demo   build, then start it with Postgres and the sample records, and run the smoke checks
 *   down   stop the demo and remove its database
 *   image  build the self-contained demo image from the packages on npm, and load it (TST-IMG-12)
 *   image-test  start that image with a plain docker run and run the smoke checks
 *   image-describe  set the Docker Hub page (DOCKERHUB_USERNAME, DOCKERHUB_TOKEN)
 *   image-push  build it for both architectures and push it to the registries in IMAGE_REGISTRIES
 * Needs Docker and internet access. DECISIONS_PORT (default 7007) is where you open it.
 */
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { parse } from 'yaml';
import { join, resolve } from 'node:path';
import { REGISTRY, publishToRegistry } from '../consumer/registry.mjs';
import { smoke } from '../consumer/smoke.mjs';
import { ensurePort, realDeps } from '../port.mjs';
import { describeHub } from './describe.mjs';
import { waitForVersion } from './wait.mjs';
import { liveRepos, writeDemoConfig } from './demo-config.mjs';
import {
  bakeConfig,
  DESCRIPTION,
  IMAGE_NAME,
  builderArgs,
  imageTags,
  liveEnv,
  stockBuildArgs,
  stubBundleArgs,
} from './plan.mjs';

const command = process.argv[2];
const port = Number(process.env.DECISIONS_PORT ?? 7007);
const tag = process.env.DECISIONS_IMAGE ?? 'decisions-stock:local';
const outDir = resolve('.docker-app');
const consumer = ['compose', '-f', 'docker/consumer/compose.yaml'];
const stock = ['compose', '-f', 'docker/stock/compose.yaml'];

const run = (cmd, args, env = {}) => {
  const r = spawnSync(cmd, args, {
    stdio: 'inherit',
    env: { ...process.env, ...env },
  });
  if (r.status !== 0)
    throw new Error(
      `${cmd} ${args.slice(0, 4).join(' ')} failed with ${r.status}`,
    );
};

/** The repository demo's checkouts: the fictional acme repositories and public ADR/RFC repositories. */
function ensureDemoRepos() {
  if (!existsSync('.demo/repos/acme')) {
    console.log('Preparing the demo repositories (yarn demo:prepare) ...');
    run('node', ['.yarn/releases/yarn-4.19.0.cjs', 'demo:prepare']);
  }
}

async function build() {
  ensureDemoRepos();
  writeDemoConfig(join(outDir, 'demo-config.yaml'));
  run('node', ['.yarn/releases/yarn-4.19.0.cjs', 'build:all']);
  run('docker', [...consumer, 'up', '-d', '--wait', 'verdaccio']);
  try {
    await publishToRegistry(run);
    run('docker', [
      'build',
      '-f',
      'docker/consumer/Dockerfile',
      '-t',
      'decisions-builder:local',
      '.',
    ]);
    run(
      'docker',
      builderArgs({
        outDir,
        registry: REGISTRY.replace('localhost', 'host.docker.internal'),
        image: 'decisions-builder:local',
      }),
    );
    run('docker', stockBuildArgs(outDir, tag));
  } finally {
    spawnSync('docker', [...consumer, 'down', '-v'], { stdio: 'inherit' });
  }
  console.log(`\n✓ built ${tag} with Backstage's own Dockerfile`);
}

if (
  ![
    'build',
    'demo',
    'down',
    'image',
    'image-test',
    'image-push',
    'image-describe',
  ].includes(command)
) {
  console.error(
    'usage: docker:build | docker:demo | docker:down | image | image-test | image-push',
  );
  process.exit(2);
}
if (spawnSync('docker', ['info'], { stdio: 'ignore' }).status !== 0) {
  console.error(
    'Docker is not running or not installed. Start Docker Desktop (or the Docker daemon) and try again.',
  );
  process.exit(2);
}

/** The version of the plugin that names the image's tags. */
const pluginVersion = () =>
  JSON.parse(readFileSync('plugins/decision-records/package.json', 'utf8'))
    .version;
const localImage = 'decision-records-demo:test';
const container = 'decision-records-demo-test';
const demoContext = join(outDir, 'demo-context');

/** The packages as published on npm, in Backstage's own image, plus the demo layer; one architecture, loaded. */
async function buildImage() {
  ensureDemoRepos();
  rmSync(demoContext, { recursive: true, force: true });
  mkdirSync(demoContext, { recursive: true });
  cpSync('.demo/repos', join(demoContext, 'repos'), { recursive: true });
  cpSync('examples', join(demoContext, 'examples'), { recursive: true });
  cpSync(
    'docker/demo/app-config.image.yaml',
    join(demoContext, 'app-config.image.yaml'),
  );
  writeDemoConfig(join(demoContext, 'app-config.demo.yaml'));
  run(
    'node_modules/.bin/esbuild',
    stubBundleArgs(join(demoContext, 'confluence.mjs')),
  );
  run('docker', [
    'build',
    '-f',
    'docker/consumer/Dockerfile',
    '-t',
    'decisions-builder:local',
    '.',
  ]);
  // no registry: the builder installs from npmjs.com, which is what a user gets. IMAGE_REGISTRY names a throw-away one,
  // to rehearse the release from this checkout before anything is published.
  run(
    'docker',
    builderArgs({
      outDir,
      registry: process.env.IMAGE_REGISTRY,
      image: 'decisions-builder:local',
    }),
  );
}

function bake(tags, platforms, extra, version) {
  const file = join(outDir, 'bake.json');
  writeFileSync(
    file,
    JSON.stringify(
      bakeConfig({
        stock: join(outDir, 'app'),
        demo: demoContext,
        dockerfile: resolve('docker/demo/Dockerfile'),
        tags,
        platforms,
        version,
      }),
    ),
  );
  run('docker', ['buildx', 'bake', '-f', file, ...extra]);
}

try {
  if (command === 'image') {
    // straight after a release the registries can take a while to serve the new version (TST-IMG-20)
    if (!process.env.IMAGE_REGISTRY)
      await waitForVersion({
        name: '@gpachnanda/plugin-decision-records',
        version: pluginVersion(),
      });
    await buildImage();
    bake([localImage], ['linux/amd64'], ['--load'], pluginVersion());
    console.log(`\n✓ built ${localImage}`);
  } else if (command === 'image-test') {
    spawnSync('docker', ['rm', '-f', container], { stdio: 'ignore' });
    run('docker', [
      'run',
      '-d',
      '--name',
      container,
      '-p',
      `${port}:7007`,
      '-p',
      '127.0.0.1:8099:8099',
      localImage,
    ]);
    try {
      await smoke({
        sample: 'gRPC',
        rich: true,
        search: true,
        // a user opens the demo and searches: it has to work within 45 s of being ready (TST-IMG-16)
        searchWithinMs: 45_000,
        confluence: 'http://localhost:8099',
        front: `http://localhost:${port}`,
        back: `http://localhost:${port}`,
      });
    } catch (e) {
      spawnSync('docker', ['logs', '--tail', '80', container], {
        stdio: 'inherit',
      });
      throw e;
    } finally {
      spawnSync('docker', ['rm', '-f', container], { stdio: 'ignore' });
    }
  } else if (command === 'image-push') {
    const registries = (process.env.IMAGE_REGISTRIES ?? '')
      .split(/\s+/)
      .filter(Boolean);
    if (!registries.length)
      throw new Error('IMAGE_REGISTRIES names no registry');
    const version = pluginVersion();
    // the architectures other than the runner's are built under emulation; the amd64 layers come from the cache
    bake(
      imageTags(version, registries),
      ['linux/amd64', 'linux/arm64'],
      ['--push'],
      version,
    );
    console.log(`\n✓ pushed ${version} to ${registries.join(', ')}`);
  } else if (command === 'image-describe') {
    const { DOCKERHUB_USERNAME: username, DOCKERHUB_TOKEN: token } =
      process.env;
    if (!username || !token)
      throw new Error('DOCKERHUB_USERNAME and DOCKERHUB_TOKEN are needed');
    await describeHub(fetch, {
      username,
      token,
      repo: `${username}/${IMAGE_NAME}`,
      short: DESCRIPTION,
      full: readFileSync('docker/demo/README.md', 'utf8'),
    });
    console.log('✓ described the image on Docker Hub');
  } else if (command === 'down') {
    run('docker', [...stock, 'down', '-v']);
  } else {
    // a demo that is still running from last time would hold the port: clear it first, so the command can be repeated
    if (command === 'demo') run('docker', [...stock, 'down', '-v']);
    if (
      command === 'demo' &&
      !(await ensurePort(port, 'the demo', realDeps()))
    ) {
      console.error(
        `Or pick another port: DECISIONS_PORT=7100 yarn docker:demo`,
      );
      process.exit(2);
    }
    await build();
    if (command === 'demo') {
      // a fresh database: Backstage remembers when it last scanned, so an old one would show the old records
      run('docker', [...stock, 'down', '-v']);
      run('docker', [...stock, 'up', '-d'], {
        DECISIONS_PORT: String(port),
        DECISIONS_IMAGE: tag,
        // with a GitHub token the public example repositories are read live (SCM-LOC-6)
        ...liveEnv(
          process.env,
          liveRepos(parse(readFileSync('app-config.yaml', 'utf8'))),
        ),
      });
      await smoke({
        sample: 'gRPC',
        rich: true,
        front: `http://localhost:${port}`,
        back: `http://localhost:${port}`,
      });
      run('node', ['scripts/image/vault-check.mjs'], {
        VAULT_PORT: process.env.VAULT_PORT ?? '8200',
      });
      console.log(
        `\n✓ the demo is running: open http://localhost:${port}\n  stop it with: yarn docker:down`,
      );
    }
  }
} catch (e) {
  console.error(`\n✗ ${e.message}`);
  if (command === 'demo')
    spawnSync('docker', [...stock, 'logs', '--tail', '80', 'app'], {
      stdio: 'inherit',
    });
  process.exit(1);
}
