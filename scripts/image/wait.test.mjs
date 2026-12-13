import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tarballUrls, waitForVersion } from './wait.mjs';

const pkg = { name: '@gpachnanda/plugin-decision-records', version: '0.5.3' };

test('T-TST-IMG-20 the tarball is asked for on npmjs.com and on the mirror the builder installs from', () => {
  assert.deepEqual(tarballUrls(pkg), [
    'https://registry.npmjs.org/@gpachnanda/plugin-decision-records/-/plugin-decision-records-0.5.3.tgz',
    'https://registry.yarnpkg.com/@gpachnanda/plugin-decision-records/-/plugin-decision-records-0.5.3.tgz',
  ]);
});

test('T-TST-IMG-20 it returns once every registry serves the version, after waiting out the ones that do not yet', async () => {
  const answers = [404, 200, 404, 200, 200, 200];
  const asked = [];
  const waits = [];
  await waitForVersion(pkg, {
    head: async url => {
      asked.push(url);
      return answers.shift();
    },
    sleep: async ms => waits.push(ms),
    now: () => 0,
  });
  assert.equal(asked.length, 6);
  assert.deepEqual(waits, [10_000, 10_000]);
});

test('T-TST-IMG-20 it fails, naming the version and the registry, when the version never appears', async () => {
  let clock = 0;
  await assert.rejects(
    waitForVersion(pkg, {
      head: async () => 404,
      sleep: async ms => {
        clock += ms;
      },
      now: () => clock,
      timeoutMs: 25_000,
    }),
    /0\.5\.3.*registry\.npmjs\.org.*404/s,
  );
});

test('T-TST-IMG-20 a request that throws counts as not served yet', async () => {
  const answers = [new Error('offline'), 200, 200, 200];
  await waitForVersion(pkg, {
    head: async () => {
      const a = answers.shift();
      if (a instanceof Error) throw a;
      return a;
    },
    sleep: async () => {},
    now: () => 0,
  });
  assert.equal(answers.length, 0);
});
