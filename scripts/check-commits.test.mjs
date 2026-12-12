import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { checkMessage, checkTitle } from './check-commits.mjs';

const SIGN = '\n\nSigned-off-by: A Person <a@example.com>';
const ok = (subject, extra = '') => `${subject}${extra}${SIGN}`;
const reasons = (msg, opts) => checkMessage(msg, opts).map(p => p.rule);

test('T-GIT-1 accepts a message that follows the form, with or without scope, body and breaking mark', () => {
  assert.deepEqual(checkMessage(ok('feat: add token refresh')), []);
  assert.deepEqual(
    checkMessage(ok('fix(auth): reject expired refresh tokens')),
    [],
  );
  assert.deepEqual(
    checkMessage(ok('feat(api)!: change the auth header format')),
    [],
  );
  assert.deepEqual(
    checkMessage(
      ok(
        'refactor(ui): split the table',
        '\n\nThe table did three jobs, so a change to one broke the others.\nIt now has one job each.\n\nCloses #402',
      ),
    ),
    [],
  );
  for (const type of [
    'perf',
    'docs',
    'test',
    'build',
    'ci',
    'chore',
    'revert',
  ]) {
    assert.deepEqual(checkMessage(ok(`${type}: do the thing`)), [], type);
  }
});

test('T-GIT-1 refuses each way of breaking the form, and says why', () => {
  assert.deepEqual(reasons(ok('fixed stuff')), ['form']);
  assert.deepEqual(reasons(ok('wip: stuff')), ['form']);
  assert.deepEqual(reasons(ok('Feat: add a thing')), ['form']);
  assert.deepEqual(reasons(ok('feat:add a thing')), ['form']);
  assert.deepEqual(reasons(ok('feat: Add a thing')), ['lower-case']);
  assert.deepEqual(reasons(ok('feat: add a thing.')), ['full-stop']);
  assert.deepEqual(reasons(ok('feat: added a thing')), ['imperative']);
  assert.deepEqual(reasons(ok('fix: fixes a thing')), ['imperative']);
  assert.deepEqual(reasons(ok('fix: fixing a thing')), ['imperative']);
  assert.deepEqual(reasons(ok(`feat: ${'a'.repeat(70)}`)), ['length']);
  assert.deepEqual(
    reasons(ok('feat: add a thing', '\nA body with no blank line.')),
    ['blank-line'],
  );
  assert.deepEqual(
    reasons(ok('feat: add a thing', `\n\n${'word '.repeat(20)}`)),
    ['body-width'],
  );
  assert.deepEqual(reasons(''), ['form']);
  assert.match(
    checkMessage(ok('fixed stuff'))[0].message,
    /type\(scope\): summary/,
  );
});

test('T-GIT-1 lets a long body line hold a link or indented code, and ignores comment lines', () => {
  const link = `\n\nSee https://example.com/${'a'.repeat(80)} for why.`;
  assert.deepEqual(checkMessage(ok('docs: explain the choice', link)), []);
  const code = `\n\n    ${'x'.repeat(90)}`;
  assert.deepEqual(checkMessage(ok('docs: explain the choice', code)), []);
  const comment = `${ok('docs: explain the choice')}\n# ${'comment '.repeat(
    30,
  )}`;
  assert.deepEqual(checkMessage(comment), []);
});

test('T-GIT-2 refuses a commit without a sign-off, and accepts what git writes itself', () => {
  assert.deepEqual(reasons('feat: add a thing'), ['sign-off']);
  assert.deepEqual(checkMessage('feat: add a thing', { signOff: false }), []);
  assert.deepEqual(checkMessage('Merge branch "x" into main'), []);
  assert.deepEqual(checkMessage('Merge pull request #3 from a/b'), []);
  assert.deepEqual(
    checkMessage('Revert "feat: add a thing"\n\nThis reverts commit abc.'),
    [],
  );
});

test('T-GIT-2 accepts a sign-off from a trailer block among others', () => {
  const msg =
    'fix: stop a crash\n\nSigned-off-by: A <a@x.io>\nCo-Authored-By: B <b@x.io>';
  assert.deepEqual(checkMessage(msg), []);
});

test('T-GIT-1 checks a pull request title by the same rules, with no sign-off', () => {
  assert.deepEqual(checkTitle('feat(ui): show before and after'), []);
  assert.deepEqual(
    checkTitle('Show before and after').map(p => p.rule),
    ['form'],
  );
});

test('T-GIT-4 a title may pass the length limit when the caller says so, and every other rule still applies', () => {
  const long =
    'build(deps): bump actions/setup-node from 7.1.0 to 7.2.0 in the actions group across 1 directory';
  assert.deepEqual(
    checkTitle(long).map(p => p.rule),
    ['length'],
  );
  assert.deepEqual(checkTitle(long, { limit: false }), []);
  assert.deepEqual(
    checkTitle('Bump a thing in the actions group across 1 directory', {
      limit: false,
    }).map(p => p.rule),
    ['form'],
  );
  const run = args =>
    spawnSync('node', ['scripts/check-commits.mjs', ...args], {
      encoding: 'utf8',
    });
  assert.equal(run(['--title', long]).status, 1);
  assert.equal(run(['--title', long, '--no-title-limit']).status, 0);
});

test('T-GIT-5 a body line may pass the width limit when the caller says so, and every other rule still applies', () => {
  const dep =
    'build(deps): bump the npm group with 9 updates\n\nUpdates `@backstage-community/plugin-adr-backend` from 1.2.3 to 1.2.4 in the group';
  assert.deepEqual(reasons(dep, { signOff: false }), ['body-width']);
  assert.deepEqual(reasons(dep, { signOff: false, bodyWidth: false }), []);
  assert.deepEqual(
    reasons('Bump a thing\n\nlong', { signOff: false, bodyWidth: false }),
    ['form'],
  );
  assert.deepEqual(
    reasons('build(deps): bump a thing\nno blank line', {
      signOff: false,
      bodyWidth: false,
    }),
    ['blank-line'],
  );
  const run = args =>
    spawnSync('node', ['scripts/check-commits.mjs', '--file', ...args], {
      encoding: 'utf8',
    });
  const file = join(mkdtempSync(join(tmpdir(), 'cc-')), 'msg');
  writeFileSync(file, dep);
  assert.equal(run([file, '--no-sign-off']).status, 1);
  assert.equal(run([file, '--no-sign-off', '--no-body-width']).status, 0);
});

test('T-GIT-3 the hook, CI and the branch ruleset use the one script', () => {
  const hook = readFileSync(
    new URL('../.githooks/commit-msg', import.meta.url),
    'utf8',
  );
  assert.match(hook, /scripts\/check-commits\.mjs/);
  assert.match(hook, /--file "\$1"/);
  const ci = readFileSync(
    new URL('../.github/workflows/commits.yml', import.meta.url),
    'utf8',
  );
  assert.match(ci, /\n {2}commits:/);
  assert.match(ci, /edited/);
  assert.match(ci, /check-commits\.mjs --title/);
  assert.match(ci, /check-commits\.mjs --range/);
  assert.match(ci, /dependabot\[bot\]/);
  assert.match(ci, /--no-title-limit/);
  assert.match(ci, /--no-body-width/);
  const deps = readFileSync(
    new URL('../.github/dependabot.yml', import.meta.url),
    'utf8',
  );
  assert.match(deps, /prefix: build/);
});
