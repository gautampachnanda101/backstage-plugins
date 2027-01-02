#!/usr/bin/env node
/*
 * yarn demo:published | demo:published:down | demo:published:logs | demo:published:pull (TST-IMG-19): show the demo off from the image that
 * was published, with nothing built and nothing mounted. It pulls the newest image, starts it, waits until it really
 * works (the smoke checks, search included), then says where to click.
 *   DECISIONS_PORT=7100   another port (default 7007)
 *   DEMO_TAG=0.5.2        a version instead of latest
 *   NO_EXAMPLES=1         start without the example repositories and catalog
 *   GITHUB_TOKEN          if set, the public example repositories are read live (passed by name, never printed)
 */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { smoke } from '../consumer/smoke.mjs';
import { ensurePort, realDeps } from '../port.mjs';

export const CONTAINER = 'decision-records-demo-show';
export const IMAGE = 'gautampachnanda/decision-records-demo:latest';

/** `docker run` arguments (TST-IMG-19). Nothing secret is ever in them: a token goes by name only. */
export function showRunArgs({ port, image, env }) {
  const origin = `http://localhost:${port}`;
  return [
    'run',
    '-d',
    '--rm',
    '--pull',
    'always',
    '--name',
    CONTAINER,
    '-p',
    `${port}:7007`,
    // the published pages open in the browser, from this machine only (TST-IMG-37)
    '-p',
    '127.0.0.1:8099:8099',
    ...(port === 7007
      ? []
      : [
          '-e',
          `APP_CONFIG_app_baseUrl="${origin}"`,
          '-e',
          `APP_CONFIG_backend_baseUrl="${origin}"`,
        ]),
    ...(env.NO_EXAMPLES
      ? [
          '-e',
          'APP_CONFIG_decisionRecords_discovery_repos=[]',
          '-e',
          'APP_CONFIG_catalog_locations=[]',
        ]
      : []),
    ...(env.GITHUB_TOKEN ? ['-e', 'GITHUB_TOKEN'] : []),
    image,
  ];
}

/** `docker pull` arguments: the newest published image, without starting anything. */
export function pullArgs(image) {
  return ['pull', image];
}

/** What to click, in the order that tells the story. */
export function talkingPoints(origin) {
  return [
    `Open ${origin} and choose Enter to sign in as a guest.`,
    '1. Decisions: every ADR and RFC from many repositories, with status, owner and health.',
    '2. Search (sidebar): type a word, then use the facets and the saved searches. Try "gRPC" or "PostgreSQL".',
    '3. A record: open one to see its history, links and checks.',
    '4. Organisations: the organisation tree and who owns what.',
    '5. Tech Insights: scorecards built from the records.',
    '6. Publish: on a record, choose Publish to Confluence, or many at once under Decisions, Publish; see the pages at http://localhost:8099/wiki/preview (a stand-in, not Confluence).',
    'Search can show an error for the first minute after a start: it is Backstage building its first index.',
  ];
}

const run = (args, opts = {}) =>
  spawnSync('docker', args, { stdio: 'inherit', ...opts });

async function main(command) {
  const port = Number(process.env.DECISIONS_PORT ?? 7007);
  const image = `gautampachnanda/decision-records-demo:${
    process.env.DEMO_TAG ?? 'latest'
  }`;
  if (run(['info'], { stdio: 'ignore' }).status !== 0) {
    console.error(
      'Docker is not running or not installed. Start Docker Desktop and try again.',
    );
    process.exit(2);
  }
  if (command === 'pull') {
    process.exit(run(pullArgs(image)).status ?? 1);
  }
  if (command === 'down') {
    run(['rm', '-f', CONTAINER]);
    return;
  }
  if (command === 'logs') {
    run(['logs', '-f', '--tail', '100', CONTAINER]);
    return;
  }
  // a demo left from last time holds the port: clear our own container, then check the port
  run(['rm', '-f', CONTAINER], { stdio: 'ignore' });
  if (!(await ensurePort(8099, 'the stand-in Confluence', realDeps()))) {
    process.exit(2);
  }
  if (!(await ensurePort(port, 'the demo', realDeps()))) {
    console.error('Or pick another port: DECISIONS_PORT=7100 make show');
    process.exit(2);
  }
  console.log(`Starting ${image} (pulling the newest) ...`);
  if (run(showRunArgs({ port, image, env: process.env })).status !== 0)
    process.exit(1);
  const origin = `http://localhost:${port}`;
  try {
    console.log('Waiting until it really works (about a minute) ...');
    await smoke({
      sample: 'gRPC',
      rich: !process.env.NO_EXAMPLES,
      search: !process.env.NO_EXAMPLES,
      front: origin,
      back: origin,
      confluence: process.env.NO_EXAMPLES
        ? undefined
        : 'http://localhost:8099',
    });
  } catch (e) {
    console.error(`\n✗ ${e.message}`);
    run(['logs', '--tail', '60', CONTAINER]);
    process.exit(1);
  }
  console.log(`\n✓ the demo is running\n\n${talkingPoints(origin).join('\n')}`);
  console.log('\nStop it with: make show-down');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main(process.argv[2] ?? 'up');
}
