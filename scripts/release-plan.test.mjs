import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { releasePlan } from './release-plan.mjs';

const pkg = (name, version, extra = {}) => ({
  name,
  version,
  private: false,
  publishConfig: { access: 'public' },
  ...extra,
});

test('T-REL-1 only packages whose stable version increased are published', () => {
  const before = [pkg('@s/a', '0.0.1'), pkg('@s/b', '1.2.3')];
  const now = [pkg('@s/a', '0.0.1'), pkg('@s/b', '1.3.0')];
  assert.deepEqual(releasePlan(before, now), [
    { name: '@s/b', version: '1.3.0' },
  ]);
  assert.deepEqual(releasePlan(now, now), []);
});

test('T-REL-1 a package that is new since the previous push counts as 0.0.0', () => {
  assert.deepEqual(releasePlan([], [pkg('@s/a', '0.0.1')]), [
    { name: '@s/a', version: '0.0.1' },
  ]);
  assert.deepEqual(releasePlan([], [pkg('@s/a', '0.0.0')]), []);
});

test('T-REL-2 a version that goes down, or is not a plain X.Y.Z, stops the release', () => {
  assert.throws(
    () => releasePlan([pkg('@s/a', '1.1.0')], [pkg('@s/a', '1.0.9')]),
    /must increase/,
  );
  for (const v of ['1.0.1-beta.1', 'v1.0.1', '01.0.1', 'x']) {
    assert.throws(
      () => releasePlan([pkg('@s/a', '1.0.0')], [pkg('@s/a', v)]),
      /stable X\.Y\.Z/,
    );
  }
});

test('T-REL-2 a package that is published must be public', () => {
  assert.throws(
    () =>
      releasePlan(
        [],
        [pkg('@s/a', '0.0.1', { publishConfig: { access: 'restricted' } })],
      ),
    /public/,
  );
});

test('T-REL-2 private packages are never published', () => {
  assert.deepEqual(
    releasePlan([], [pkg('app', '1.0.0', { private: true })]),
    [],
  );
});

test('T-REL-3 the command compares real commits, writes the GitHub outputs, and refuses a missing base', t => {
  const dir = mkdtempSync(join(tmpdir(), 'release-plan-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const git = (...args) => {
    const r = spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  mkdirSync(join(dir, 'scripts'));
  mkdirSync(join(dir, 'plugins/a'), { recursive: true });
  mkdirSync(join(dir, 'plugins/not-a-package'), { recursive: true });
  copyFileSync(
    new URL('./release-plan.mjs', import.meta.url),
    join(dir, 'scripts/release-plan.mjs'),
  );
  const write = v =>
    writeFileSync(
      join(dir, 'plugins/a/package.json'),
      JSON.stringify(pkg('@s/a', v)),
    );
  const run = base => {
    const out = join(dir, 'out.txt');
    writeFileSync(out, '');
    const r = spawnSync('node', ['scripts/release-plan.mjs'], {
      cwd: dir,
      encoding: 'utf8',
      env: { ...process.env, RELEASE_BASE: base, GITHUB_OUTPUT: out },
    });
    return {
      status: r.status,
      text: r.stdout + r.stderr,
      out: readFileSync(out, 'utf8'),
    };
  };
  git('init', '-q');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 't');
  write('0.0.0');
  git('add', '.');
  git('commit', '-q', '-m', 'one');
  const first = git('rev-parse', 'HEAD');
  write('0.0.1');
  git('commit', '-q', '-am', 'two');

  const up = run(first);
  assert.equal(up.status, 0, up.text);
  assert.match(up.text, /Publish @s\/a@0\.0\.1/);
  assert.equal(up.out, 'publish=true\npackages=["@s/a"]\n');

  const same = run(git('rev-parse', 'HEAD'));
  assert.equal(same.status, 0, same.text);
  assert.match(same.text, /nothing to publish/);
  assert.equal(same.out, 'publish=false\npackages=[]\n');

  assert.equal(run('').status, 1);
  assert.match(run('').text, /full previous push commit SHA/);
  assert.equal(run('0'.repeat(40)).status, 1);

  write('0.0.0');
  const down = run(git('rev-parse', 'HEAD'));
  assert.equal(down.status, 1);
  assert.match(down.text, /must increase/);
  write('bad');
  const bad = run(first);
  assert.equal(bad.status, 1);
  assert.match(bad.text, /release-plan: .*stable X\.Y\.Z/);
});
