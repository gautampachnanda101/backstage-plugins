import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  CONTAINER,
  IMAGE,
  pullArgs,
  showRunArgs,
  talkingPoints,
} from './show.mjs';

const makefile = readFileSync(
  new URL('../../Makefile', import.meta.url),
  'utf8',
);
const pkg = JSON.parse(
  readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
);

test('T-TST-IMG-19 the show-off demo runs the published image, named, on the chosen port, and removes itself when stopped', () => {
  const args = showRunArgs({ port: 7007, image: IMAGE, env: {} });
  assert.deepEqual(args.slice(0, 3), ['run', '-d', '--rm']);
  assert.equal(args[args.indexOf('--name') + 1], CONTAINER);
  assert.equal(args[args.indexOf('-p') + 1], '7007:7007');
  // the published pages open in the browser, from this machine only (TST-IMG-35)
  assert.ok(args.includes('127.0.0.1:8099:8099'));
  assert.equal(args.at(-1), 'gautampachnanda/decision-records-demo:latest');
  assert.ok(
    args.includes('--pull') && args.includes('always'),
    'always the latest published image',
  );
});

test('T-TST-IMG-19 another port tells the app its own address, and the default port needs no override', () => {
  const other = showRunArgs({ port: 7100, image: IMAGE, env: {} }).join(' ');
  assert.match(other, /-p 7100:7007/);
  assert.match(other, /APP_CONFIG_app_baseUrl="http:\/\/localhost:7100"/);
  assert.match(other, /APP_CONFIG_backend_baseUrl="http:\/\/localhost:7100"/);
  assert.doesNotMatch(
    showRunArgs({ port: 7007, image: IMAGE, env: {} }).join(' '),
    /baseUrl/,
  );
});

test('T-TST-IMG-19 NO_EXAMPLES switches the examples off, and a GitHub token is passed by name, never by value', () => {
  const off = showRunArgs({
    port: 7007,
    image: IMAGE,
    env: { NO_EXAMPLES: '1' },
  }).join(' ');
  assert.match(off, /APP_CONFIG_decisionRecords_discovery_repos=\[\]/);
  assert.match(off, /APP_CONFIG_catalog_locations=\[\]/);
  const live = showRunArgs({
    port: 7007,
    image: IMAGE,
    env: { GITHUB_TOKEN: 'ghp_secretvalue' },
  });
  assert.ok(live.includes('GITHUB_TOKEN'));
  assert.doesNotMatch(live.join(' '), /ghp_secretvalue/);
  assert.doesNotMatch(
    showRunArgs({ port: 7007, image: IMAGE, env: {} }).join(' '),
    /GITHUB_TOKEN/,
  );
});

test('T-TST-IMG-19 a version can be chosen with DEMO_TAG', () => {
  assert.equal(
    showRunArgs({
      port: 7007,
      image: `${IMAGE.split(':')[0]}:0.5.2`,
      env: {},
    }).at(-1),
    'gautampachnanda/decision-records-demo:0.5.2',
  );
});

test('T-TST-IMG-19 the talking points say where to click, with the address', () => {
  const text = talkingPoints('http://localhost:7007').join('\n');
  assert.match(text, /http:\/\/localhost:7007/);
  for (const w of [
    'Enter',
    'Decisions',
    'Search',
    'Organisations',
    'Tech Insights',
  ])
    assert.match(text, new RegExp(w));
});

test('T-TST-IMG-19 make has targets that run it through yarn scripts that exist', () => {
  for (const [target, script] of [
    ['show', 'demo:published'],
    ['show-down', 'demo:published:down'],
    ['show-logs', 'demo:published:logs'],
    ['show-update', 'demo:published:pull'],
  ]) {
    assert.match(makefile, new RegExp(`^${target}:.*## .{9,}$`, 'm'), target);
    assert.match(
      makefile,
      new RegExp(`@\\$\\(YARN\\) ${script}$`, 'm'),
      script,
    );
    assert.ok(pkg.scripts[script], `${script} in package.json`);
    assert.match(pkg.scripts[script], /scripts\/image\/show\.mjs/);
  }
});

test('T-TST-IMG-19 the newest published image can be fetched on its own, without starting it, for the chosen version', () => {
  assert.deepEqual(pullArgs('gautampachnanda/decision-records-demo:latest'), [
    'pull',
    'gautampachnanda/decision-records-demo:latest',
  ]);
});
