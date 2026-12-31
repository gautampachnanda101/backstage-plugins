import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { STEPS, checkEnv, stepsFor, wantedNodeMajor } from './verify.mjs';

const ci = readFileSync(
  new URL('../.github/workflows/ci.yml', import.meta.url),
  'utf8',
);
const verifyJob = ci.slice(ci.indexOf('verify:'), ci.indexOf('\n  e2e:'));
const inCi = [...verifyJob.matchAll(/yarn-4\.19\.0\.cjs ([\w:-]+)/g)].map(
  m => m[1],
);

test('T-GATE-1 yarn verify runs every check the CI verify job runs, in the same order', () => {
  const local = STEPS.map(s => s.script);
  // install, the network audit and the report diff are not repeated locally (the diff is its own step)
  const shared = inCi.filter(s => !['install', 'npm'].includes(s));
  assert.deepEqual(
    local,
    shared.filter(s => local.includes(s)),
  );
  assert.deepEqual(
    shared.filter(s => !local.includes(s)),
    [],
    'a check in ci.yml is missing from scripts/verify.mjs',
  );
});

test('T-GATE-2 the pre-push hook runs yarn verify, and prepare points git at the hooks', () => {
  const hook = readFileSync(
    new URL('../.githooks/pre-push', import.meta.url),
    'utf8',
  );
  assert.match(hook, /scripts\/verify\.mjs/);
  const pkg = JSON.parse(
    readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
  );
  assert.equal(pkg.scripts.verify, 'node scripts/verify.mjs');
  assert.equal(pkg.scripts.prepare, 'node scripts/install-hooks.mjs');
  assert.match(
    readFileSync(new URL('./install-hooks.mjs', import.meta.url), 'utf8'),
    /core\.hooksPath/,
  );
});

test('T-GATE-3 yarn verify reads the Node major version that .tool-versions asks for', () => {
  assert.equal(wantedNodeMajor('nodejs 24.22.3\nyarn 4\n'), 24);
  assert.equal(wantedNodeMajor('yarn 4\n'), undefined);
  const real = readFileSync(
    new URL('../.tool-versions', import.meta.url),
    'utf8',
  );
  assert.ok(wantedNodeMajor(real) >= 24);
});

test('T-GATE-4 the checks run without the variables git sets for a hook, so test repositories never write to the real one', () => {
  const env = checkEnv({
    PATH: '/bin',
    GIT_DIR: '/work/.git/worktrees/x',
    GIT_WORK_TREE: '/work',
    GIT_INDEX_FILE: '/work/.git/index',
    GIT_COMMON_DIR: '/work/.git',
    GIT_PREFIX: '',
    GIT_OBJECT_DIRECTORY: '/work/.git/objects',
    GIT_ALTERNATE_OBJECT_DIRECTORIES: '/x',
    GIT_NAMESPACE: 'n',
    GIT_AUTHOR_NAME: 'Ada',
  });
  assert.deepEqual(env, { PATH: '/bin', GIT_AUTHOR_NAME: 'Ada', CI: '1' });
});

test('T-GATE-5 yarn verify runs only the documentation checks when every changed file is a Markdown page, and every check otherwise', () => {
  const labels = changed => stepsFor(changed).map(s => s.label);
  assert.deepEqual(
    labels(['README.md', 'docs/post-release.md', '.changeset/a.md']),
    ['docs lint', 'docs match the code'],
  );
  // one file of code, a script, a config, a fixture or an unknown change is enough for the full list
  for (const other of [
    'plugins/x/src/a.ts',
    'scripts/verify.mjs',
    'package.json',
    'examples/examples.yaml',
    'examples/docs/a.md',
    'plugins/x/src/fixture.md',
    'docs/diagram.svg',
  ]) {
    assert.deepEqual(stepsFor(['README.md', other]), STEPS, other);
  }
  assert.deepEqual(stepsFor([]), STEPS);
  assert.deepEqual(stepsFor(undefined), STEPS);
});
