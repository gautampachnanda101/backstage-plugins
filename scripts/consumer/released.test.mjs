import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { localPackages, missingFromNpm } from './released.mjs';

const pkgs = [
  { name: '@s/a', version: '1.0.0' },
  { name: '@s/b', version: '2.0.0' },
];
const served = map => async url => {
  const name = decodeURIComponent(url.split('/').pop());
  const versions = map[name];
  return versions
    ? {
        ok: true,
        json: async () => ({
          versions: Object.fromEntries(versions.map(v => [v, {}])),
        }),
      }
    : { ok: false, status: 404 };
};

test('T-TST-REL-9 lists the packages whose version npmjs.com does not serve', async () => {
  const out = await missingFromNpm(
    pkgs,
    served({ '@s/a': ['1.0.0'], '@s/b': ['1.0.0'] }),
  );
  assert.deepEqual(out, ['@s/b@2.0.0']);
});

test('T-TST-REL-9 passes when every version is served', async () => {
  const out = await missingFromNpm(
    pkgs,
    served({ '@s/a': ['1.0.0'], '@s/b': ['2.0.0'] }),
  );
  assert.deepEqual(out, []);
});

test('T-TST-REL-9 a package the registry does not know, or a failed lookup, counts as missing', async () => {
  assert.deepEqual(await missingFromNpm(pkgs, served({})), [
    '@s/a@1.0.0',
    '@s/b@2.0.0',
  ]);
  const boom = async () => {
    throw new Error('offline');
  };
  assert.deepEqual(await missingFromNpm([pkgs[0]], boom), ['@s/a@1.0.0']);
});

test('T-TST-REL-9 localPackages reads every non-private plugin package.json', () => {
  const found = localPackages('plugins');
  assert.ok(found.length >= 9);
  for (const p of found) assert.match(p.name, /^@gpachnanda\/plugin-/);
});

test('T-TST-REL-9 the released compose override empties the registry and publishes nothing', () => {
  const text = readFileSync('docker/consumer/compose.released.yaml', 'utf8');
  assert.match(text, /CONSUMER_REGISTRY:\s*''/);
  assert.doesNotMatch(text, /publish|NPM_TOKEN/);
});
