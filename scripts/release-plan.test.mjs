import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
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
import { once } from 'node:events';
import { createServer } from 'node:http';
import { releasePlan, unpublished, unserved } from './release-plan.mjs';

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

test('T-REL-4 a package that npm does not know yet is reported, and a lookup that fails is not', async () => {
  const answer = status => async () => ({ status });
  assert.deepEqual(await unpublished(['@s/a'], answer(404)), ['@s/a']);
  assert.deepEqual(await unpublished(['@s/a'], answer(200)), []);
  assert.deepEqual(await unpublished(['@s/a'], answer(503)), []);
  assert.deepEqual(
    await unpublished(['@s/a'], async () => {
      throw new Error('offline');
    }),
    [],
  );
  const seen = [];
  await unpublished(['@s/a', '@s/b'], async url => {
    seen.push(url);
    return { status: 200 };
  });
  assert.deepEqual(seen, [
    'https://registry.npmjs.org/%40s%2Fa',
    'https://registry.npmjs.org/%40s%2Fb',
  ]);
});

test('T-REL-7 a version npm does not serve is found; a lookup that fails is not', async () => {
  const answer = status => async () => ({ status });
  const p = { name: '@s/a', version: '1.2.3' };
  assert.deepEqual(await unserved([p], answer(404)), [p]);
  assert.deepEqual(await unserved([p], answer(200)), []);
  assert.deepEqual(await unserved([p], answer(503)), []);
  assert.deepEqual(
    await unserved([p], async () => {
      throw new Error('offline');
    }),
    [],
  );
  const seen = [];
  await unserved([p], async url => {
    seen.push(url);
    return { status: 200 };
  });
  assert.deepEqual(seen, ['https://registry.npmjs.org/%40s%2Fa/1.2.3']);
});

test('T-REL-3 the command compares real commits, writes the GitHub outputs, and refuses a missing base', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'release-plan-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  let npmStatus = 200;
  let versionStatus = 200;
  // /<name> asks whether the package exists; /<name>/<version> asks whether that version is served
  const registry = createServer((req, res) =>
    res
      .writeHead(req.url.split('/').length > 2 ? versionStatus : npmStatus)
      .end(),
  );
  registry.listen(0, '127.0.0.1');
  await once(registry, 'listening');
  t.after(() => registry.close());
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
  // asynchronous: the registry above lives in this process, and a blocked process could not answer the script
  const run = async base => {
    const out = join(dir, 'out.txt');
    writeFileSync(out, '');
    const child = spawn('node', ['scripts/release-plan.mjs'], {
      cwd: dir,
      env: {
        ...process.env,
        RELEASE_BASE: base,
        GITHUB_OUTPUT: out,
        RELEASE_REGISTRY: `http://127.0.0.1:${registry.address().port}`,
      },
    });
    let text = '';
    child.stdout.on('data', d => (text += d));
    child.stderr.on('data', d => (text += d));
    const [status] = await once(child, 'close');
    return { status, text, out: readFileSync(out, 'utf8') };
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

  const up = await run(first);
  assert.equal(up.status, 0, up.text);
  assert.match(up.text, /Publish @s\/a@0\.0\.1/);
  assert.equal(up.out, 'publish=true\npackages=["@s/a"]\n');

  // a package that is not on npm yet cannot be published by the workflow: stop at once, and say what to do
  npmStatus = 404;
  const fresh = await run(first);
  assert.equal(fresh.status, 1);
  assert.match(fresh.text, /release-plan: @s\/a is not on npmjs\.com yet/);
  assert.match(fresh.text, /RELEASING\.md/);
  assert.equal(fresh.out, '');
  npmStatus = 200;

  const same = await run(git('rev-parse', 'HEAD'));
  assert.equal(same.status, 0, same.text);
  assert.match(same.text, /nothing to publish/);
  assert.equal(same.out, 'publish=false\npackages=[]\n');
  assert.doesNotMatch(same.text, /::warning/);

  // a version that is in the repository but not on npm is published, even when this push did not raise it
  versionStatus = 404;
  const missing = await run(git('rev-parse', 'HEAD'));
  assert.equal(missing.status, 0, missing.text);
  assert.match(missing.text, /Publish @s\/a@0\.0\.1/);
  assert.equal(missing.out, 'publish=true\npackages=["@s/a"]\n');
  versionStatus = 200;

  // a package that was never published stays visible on every push, even when nothing is to be published
  npmStatus = 404;
  const absent = await run(git('rev-parse', 'HEAD'));
  assert.equal(absent.status, 0, absent.text);
  assert.match(
    absent.text,
    /::warning title=Not on npm::@s\/a is not on npmjs\.com/,
  );
  assert.match(absent.text, /RELEASING\.md/);
  assert.equal(absent.out, 'publish=false\npackages=[]\n');
  npmStatus = 200;

  assert.equal((await run('')).status, 1);
  assert.match((await run('')).text, /full previous push commit SHA/);
  assert.equal((await run('0'.repeat(40))).status, 1);

  write('0.0.0');
  const down = await run(git('rev-parse', 'HEAD'));
  assert.equal(down.status, 1);
  assert.match(down.text, /must increase/);
  write('bad');
  const bad = await run(first);
  assert.equal(bad.status, 1);
  assert.match(bad.text, /release-plan: .*stable X\.Y\.Z/);
});
