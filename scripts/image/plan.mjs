/*
 * What `yarn docker:build` runs (TST-IMG-1), kept as plain functions so it can be tested without Docker.
 * Step 1: a builder container makes a stock Backstage app, installs the plugins through the guide, builds the
 * backend, and hands back only what Backstage's own Dockerfile needs. Step 2: that Dockerfile builds the image.
 */
import { join } from 'node:path';

const KEEP = [
  '.yarn/releases',
  '.yarnrc.yml',
  'backstage.json',
  'package.json',
  'yarn.lock',
  'examples',
  'fixtures',
  'app-config.yaml',
  'app-config.local.yaml',
  'app-config.production.yaml',
];

/** The shell the builder container runs. */
export const builderScript = [
  'node scripts/consumer/make-app.mjs /app',
  'cd /app',
  'yarn tsc',
  'yarn build:backend',
  'rm -rf /out/app',
  'mkdir -p /out/app/.yarn /out/app/packages/backend/dist',
  ...KEEP.map(
    f => `cp -R ${f} /out/app/${f.includes('/') ? f.split('/')[0] + '/' : ''}`,
  ),
  'cp packages/backend/Dockerfile /out/app/packages/backend/Dockerfile',
  'cp packages/backend/dist/skeleton.tar.gz packages/backend/dist/bundle.tar.gz /out/app/packages/backend/dist/',
].join(' && ');

/** `docker run` arguments for the builder container. */
export function builderArgs({ outDir, registry, image }) {
  return [
    'run',
    '--rm',
    '--add-host',
    'host.docker.internal:host-gateway',
    '-v',
    `${outDir}:/out`,
    ...(registry ? ['-e', `CONSUMER_REGISTRY=${registry}`] : []),
    // the image has every optional part (TST-IMG-8, TST-IMG-11, TST-IMG-26)
    '-e',
    'CONSUMER_EXTRAS=tech-insights,search,cryptography,confluence,architecture,demo-topologue,demo-readers',
    image,
    'sh',
    '-ec',
    builderScript,
  ];
}

/** esbuild arguments: the stand-in Confluence and what it needs, as one file for the demo image (TST-IMG-35). */
export function stubBundleArgs(outfile) {
  return [
    'scripts/confluence-local.mjs',
    '--bundle',
    '--platform=node',
    '--format=esm',
    // some of what it bundles is CommonJS and asks for Node's own modules with require
    "--banner:js=import { createRequire } from 'node:module';const require = createRequire(import.meta.url);",
    `--outfile=${outfile}`,
  ];
}

/** `docker build` arguments for Backstage's own Dockerfile, from the generated app. */
export function stockBuildArgs(outDir, tag) {
  const app = join(outDir, 'app');
  return [
    'build',
    '-f',
    join(app, 'packages/backend/Dockerfile'),
    '-t',
    tag,
    app,
  ];
}

/**
 * The repositories the demo reads live (SCM-LOC-6): the public examples, when a GitHub token is set. Without a token
 * (or with DECISIONS_LIVE=0) it stays on the sample files, so it needs no credentials.
 */
export function liveEnv(env, repos) {
  return env.GITHUB_TOKEN && env.DECISIONS_LIVE !== '0' && repos.length
    ? { DECISIONS_LIVE_REPOS: JSON.stringify(repos) }
    : {};
}

/** What the image is, in a line (TST-IMG-12). */
export const DESCRIPTION =
  'A ready-to-run Backstage with ADRs and RFCs read from git, search, health checks and Tech Insights. Everything is in memory.';
export const SOURCE = 'https://github.com/gautampachnanda101/backstage-plugins';

/** The image's name in every registry (TST-IMG-12). */
export const IMAGE_NAME = 'decision-records-demo';

/** `<registry>/decision-records-demo:<version>` and `:latest`, for each registry. */
export function imageTags(version, registries) {
  return registries.flatMap(r => [
    `${r}/${IMAGE_NAME}:${version}`,
    `${r}/${IMAGE_NAME}:latest`,
  ]);
}

/**
 * The `docker buildx bake` definition (TST-IMG-12): the stock image from Backstage's own Dockerfile, and on top of it
 * the demo layer, built in one go so that both architectures come out of the same build and nothing is pushed twice.
 * The demo's `FROM base` is the stock target.
 */
export function bakeConfig({
  stock,
  demo,
  dockerfile,
  tags,
  platforms,
  version = 'local',
}) {
  const labels = {
    'org.opencontainers.image.title': 'Decision records demo',
    'org.opencontainers.image.description': DESCRIPTION,
    'org.opencontainers.image.version': version,
    'org.opencontainers.image.source': SOURCE,
    'org.opencontainers.image.licenses': 'Apache-2.0',
  };
  return {
    group: { default: { targets: ['demo'] } },
    target: {
      stock: {
        context: stock,
        dockerfile: join(stock, 'packages/backend/Dockerfile'),
        platforms,
      },
      demo: {
        context: demo,
        dockerfile,
        contexts: { base: 'target:stock' },
        platforms,
        tags,
        labels,
        // registries read these from the index of a multi-platform image
        annotations: Object.entries(labels).map(([k, v]) => `index:${k}=${v}`),
        attest: ['type=sbom', 'type=provenance,mode=max'],
      },
    },
  };
}
