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
    // the image has Tech Insights too (TST-IMG-8); the consumer test does not ask for it
    '-e',
    'CONSUMER_EXTRAS=tech-insights',
    image,
    'sh',
    '-ec',
    builderScript,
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
