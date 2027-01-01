import assert from 'node:assert/strict';
import { test } from 'node:test';
import { needsConsumer } from './scope.mjs';

test('T-TST-CI-9 the consumer test is needed when a plugin, the guide or the harness changed', () => {
  for (const f of [
    'plugins/decision-records/src/index.ts',
    'docs/user-guide/install.md',
    'scripts/consumer/smoke.mjs',
    'docker/consumer/compose.yaml',
    '.github/workflows/consumer.yml',
  ]) {
    assert.equal(needsConsumer([f]), true, f);
  }
});

test('T-TST-CI-9 the consumer test is not needed for changes elsewhere, nor for no changes', () => {
  assert.equal(
    needsConsumer([
      '.github/workflows/commits.yml',
      'docs/spec/00-conventions.md',
      'scripts/check-commits.mjs',
      'README.md',
    ]),
    false,
  );
  assert.equal(needsConsumer([]), false);
});

test('T-TST-CI-9 one relevant file among others is enough, and similar names do not count', () => {
  assert.equal(needsConsumer(['README.md', 'plugins/x/package.json']), true);
  assert.equal(
    needsConsumer(['plugins-notes.md', 'docs/user-guides.md']),
    false,
  );
});

test('T-TST-CI-9 a package page (README, CHANGELOG) is not needed, but a guide page and source are', () => {
  assert.equal(
    needsConsumer(['plugins/cbom-common/README.md', 'plugins/x/CHANGELOG.md']),
    false,
  );
  assert.equal(needsConsumer(['plugins/x/src/notes.md']), true);
  assert.equal(needsConsumer(['docs/user-guide/install.md']), true);
});
