import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const run = (script, args, env = {}) =>
  spawnSync(process.execPath, [script, ...args], {
    encoding: 'utf8',
    env: { PATH: process.env.PATH, ...env },
    timeout: 20_000,
  });

test('T-TST-CI-19 make-app only builds the app in /app or the temporary folder, and says so before it does anything else', () => {
  for (const bad of ['/etc/evil', '/app/../etc', '/appendix']) {
    const r = run('scripts/consumer/make-app.mjs', [bad]);
    assert.equal(r.status, 1, bad);
    assert.match(r.stderr, /must be inside \/app or /, bad);
  }
});

test('T-TST-CI-19 publish-packs only reads tarballs from the folder it is given inside RUNNER_TEMP, or the working folder when that is not set', () => {
  const temp = mkdtempSync(join(tmpdir(), 'packs-'));
  writeFileSync(join(temp, 'readme.txt'), 'not a pack');
  const outside = run('scripts/publish-packs.mjs', ['/etc'], {
    RUNNER_TEMP: temp,
  });
  assert.equal(outside.status, 1);
  assert.match(outside.stderr, /must be inside/);
  const climbing = run('scripts/publish-packs.mjs', [`${temp}/../..`], {
    RUNNER_TEMP: temp,
  });
  assert.equal(climbing.status, 1);
  assert.match(climbing.stderr, /must be inside/);
  // inside RUNNER_TEMP it gets as far as looking for packs, and a folder with none publishes nothing
  const inside = run('scripts/publish-packs.mjs', [temp], {
    RUNNER_TEMP: temp,
  });
  assert.doesNotMatch(inside.stderr, /must be inside/);
});
