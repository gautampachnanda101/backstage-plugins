import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parse } from 'yaml';

const load = name =>
  parse(
    readFileSync(
      new URL(`../.github/workflows/${name}`, import.meta.url),
      'utf8',
    ),
  );
const runs = wf =>
  Object.values(wf.jobs)
    .flatMap(j => (j.steps ?? []).map(s => s.run).filter(Boolean))
    .join('\n');
const uses = wf =>
  Object.values(wf.jobs).flatMap(j =>
    (j.steps ?? []).map(s => s.uses).filter(Boolean),
  );

const release = load('release.yml');
const ci = load('ci.yml');
const consumer = load('consumer.yml');

test('T-TST-REL-6 the release workflow runs only on pushes to main, never on a pull request', () => {
  assert.deepEqual(Object.keys(release.on).sort(), ['push']);
  assert.deepEqual(release.on.push.branches, ['main']);
});

test('T-TST-REL-6 publishing waits for the consumer test on the same commit', () => {
  assert.equal(release.jobs.consumer.uses, './.github/workflows/consumer.yml');
  assert.ok([release.jobs.release.needs].flat().includes('consumer'));
});

test('T-TST-REL-6 publishing uses changesets, provenance, and the npm token only in the release job', () => {
  const job = release.jobs.release;
  assert.ok(uses(release).some(u => u.startsWith('changesets/action@')));
  assert.equal(job.permissions['id-token'], 'write');
  const text = JSON.stringify(job);
  assert.match(text, /NPM_CONFIG_PROVENANCE/);
  assert.match(text, /secrets\.NPM_TOKEN/);
  assert.doesNotMatch(JSON.stringify(release.jobs.consumer), /NPM_TOKEN/);
  assert.match(String(job.if), /gautampachnanda101\/backstage-plugins/);
});

test('T-TST-REL-6 every workflow sets least-privilege permissions and never uses pull_request_target', () => {
  for (const [name, wf] of [
    ['release', release],
    ['ci', ci],
    ['consumer', consumer],
  ]) {
    assert.ok(
      wf.permissions !== undefined,
      `${name} sets permissions at the top`,
    );
    assert.doesNotMatch(JSON.stringify(wf.on), /pull_request_target/, name);
  }
  assert.deepEqual(ci.permissions, { contents: 'read' });
});

test('T-TST-REL-6 checkouts do not keep the token, except the release job that pushes', () => {
  for (const [name, wf] of [
    ['ci', ci],
    ['consumer', consumer],
  ]) {
    for (const j of Object.values(wf.jobs)) {
      for (const s of j.steps ?? []) {
        if (String(s.uses).startsWith('actions/checkout@')) {
          assert.equal(s.with?.['persist-credentials'], false, name);
        }
      }
    }
  }
});

test('T-TST-REL-6 no step puts event data straight into a shell command', () => {
  for (const wf of [release, ci, consumer]) {
    assert.doesNotMatch(runs(wf), /\$\{\{\s*github\.(event|head_ref)/);
  }
});

test('T-TST-REL-6 CI runs every gate of TST-CI-1 and TST-CI-3', () => {
  const text = runs(ci);
  for (const gate of [
    'tsc',
    'lint:all',
    'lint:docs',
    'check:deps',
    'check:docs',
    'test:scripts',
    'test:all',
    'build:api-reports',
    'npm audit',
  ]) {
    assert.ok(text.includes(gate), gate);
  }
  assert.ok(
    ci.jobs.verify.services.postgres,
    'a Postgres service container for TST-CI-2',
  );
});

test('T-TST-REL-6 the consumer test runs for changes to plugins, the guide and the harness, weekly, and when called', () => {
  assert.deepEqual([...consumer.on.pull_request.paths].sort(), [
    '.github/workflows/consumer.yml',
    'docker/consumer/**',
    'docs/user-guide/**',
    'plugins/**',
    'scripts/consumer/**',
  ]);
  assert.ok(consumer.on.schedule[0].cron);
  assert.ok('workflow_call' in consumer.on);
  assert.match(runs(consumer), /test:consumer/);
});

test('T-TST-REL-4 the weekly run does not gate releases', () => {
  assert.ok(!('schedule' in release.on));
  assert.equal(
    consumer.jobs.consumer['continue-on-error'],
    "${{ github.event_name == 'schedule' }}",
  );
});

test('T-TST-REL-6 every third-party action is pinned to a full commit SHA', () => {
  for (const wf of [release, ci, consumer]) {
    for (const u of uses(wf)) {
      if (!u.startsWith('./')) assert.match(u, /@[0-9a-f]{40}$/, u);
    }
  }
});
