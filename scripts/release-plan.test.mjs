import assert from 'node:assert/strict';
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
