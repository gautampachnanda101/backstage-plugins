import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  STEPS,
  checkEnv,
  findGit,
  isPlainPage,
  scopeFor,
  stepsFor,
  wantedNodeMajor,
} from './verify.mjs';

const ci = readFileSync(
  new URL('../.github/workflows/ci.yml', import.meta.url),
  'utf8',
);
const verifyJob = ci.slice(ci.indexOf('verify:'), ci.indexOf('\n  e2e:'));
const inCi = [...verifyJob.matchAll(/yarn-4\.19\.0\.cjs ([\w:-]+)/g)].map(
  m => m[1],
);

test('T-GATE-1 the CI verify job runs yarn verify, so CI and a local run use one list of checks', () => {
  // the only steps ci.yml keeps of its own: the install, and the audit that needs the network
  assert.match(verifyJob, /node scripts\/verify\.mjs/);
  assert.deepEqual(
    inCi.filter(s => s !== 'install'),
    ['npm'],
    'a check in ci.yml is not in scripts/verify.mjs',
  );
  assert.deepEqual(
    STEPS.map(s => s.script),
    [
      'tsc',
      'lint:all',
      'lint:docs',
      'check:deps',
      'check:docs',
      'test:scripts',
      'test:all',
      'build:api-reports',
      'build:all',
      'check:pack',
    ],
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

test('T-GATE-6 a pull request that changes only Markdown pages skips the heavy checks, and --all or any other event runs everything (CNV-GATE-2)', () => {
  const docs = ['docs/a.md', 'README.md'];
  const list = ['plugins/x/src/a.ts'];
  const pr = { GITHUB_EVENT_NAME: 'pull_request' };
  assert.equal(scopeFor(docs, pr, []).code, false);
  assert.equal(scopeFor([...docs, ...list], pr, []).code, true);
  assert.equal(scopeFor(docs, pr, ['--all']).code, true);
  assert.equal(scopeFor(docs, { GITHUB_EVENT_NAME: 'push' }, []).code, true);
  assert.equal(scopeFor(undefined, pr, []).code, true);
  assert.equal(scopeFor([], pr, []).code, true);
  assert.equal(isPlainPage('docs/a.md'), true);
  assert.equal(isPlainPage('plugins/x/src/a.md'), false);
});

test('T-GATE-7 every heavy job of ci.yml reports on every pull request and does its work only when the scope says so (CNV-GATE-2)', () => {
  assert.doesNotMatch(ci.slice(0, ci.indexOf('jobs:')), /paths/);
  for (const job of ['e2e', 'confluence-contract']) {
    const body = ci.slice(ci.indexOf(`\n  ${job}:`)).split(/\n  [a-z-]+:\n/)[1];
    assert.match(body, /node scripts\/verify\.mjs --scope/, job);
    const after = body.slice(body.indexOf('id: scope'));
    const steps = after.split('\n      - ').slice(1);
    for (const s of steps)
      assert.match(
        s,
        /steps\.scope\.outputs\.code == 'true'/,
        `${job}: ${s.split('\n')[0]}`,
      );
  }
});

test('T-GATE-8 git is looked up in fixed folders, not along PATH, and a missing git leaves the change unreadable (CNV-GATE-1)', () => {
  assert.equal(
    findGit(p => p === '/opt/homebrew/bin/git'),
    '/opt/homebrew/bin/git',
  );
  assert.equal(
    findGit(() => false),
    undefined,
  );
});
