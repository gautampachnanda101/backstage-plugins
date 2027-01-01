import assert from 'node:assert/strict';
import { test } from 'node:test';
import { missingPackages, waitUntilPublished } from './wait-published.mjs';

const pkgs = [
  { name: '@s/a', version: '1.0.0' },
  { name: '@s/b', version: '2.0.0' },
];

test('T-TST-IMG-35 names the packages that the registry does not list yet', async () => {
  const seen = new Set(['@s/a@1.0.0']);
  assert.deepEqual(
    await missingPackages(pkgs, async (n, v) => seen.has(`${n}@${v}`)),
    ['@s/b@2.0.0'],
  );
});

test('T-TST-IMG-35 waits until every package is listed, then stops', async () => {
  let calls = 0;
  const lookup = async () => ++calls > 3;
  const sleeps = [];
  const out = await waitUntilPublished(pkgs, {
    lookup,
    sleep: async ms => sleeps.push(ms),
    attempts: 5,
  });
  assert.deepEqual(out, []);
  assert.equal(sleeps.length, 2);
});

test('T-TST-IMG-35 gives up after the attempts and says which are missing', async () => {
  const out = await waitUntilPublished(pkgs, {
    lookup: async () => false,
    sleep: async () => {},
    attempts: 3,
  });
  assert.deepEqual(out, ['@s/a@1.0.0', '@s/b@2.0.0']);
});
