import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { pinCli } from './pins.mjs';

const manifest = {
  packages: [
    { name: '@backstage/cli', version: '0.36.8' },
    { name: '@backstage/cli-defaults', version: '0.1.8' },
    { name: '@backstage/core-components', version: '1.0.0' },
  ],
};

test('T-TST-REL-16 the CLI packages are held at the versions of the release, and nothing else', () => {
  const app = { name: 'root', resolutions: { react: '18' } };
  assert.deepEqual(pinCli(app, manifest), {
    name: 'root',
    resolutions: {
      react: '18',
      '@backstage/cli': '0.36.8',
      '@backstage/cli-defaults': '0.1.8',
    },
  });
  assert.deepEqual(app.resolutions, { react: '18' });
});

test('T-TST-REL-16 a manifest version that is not a plain version is refused', () => {
  assert.throws(() =>
    pinCli({}, { packages: [{ name: '@backstage/cli', version: 'file:/x' }] }),
  );
});

test('T-TST-REL-16 the app is pinned before it is installed, and the container has the module', () => {
  const make = readFileSync(new URL('make-app.mjs', import.meta.url), 'utf8');
  const pin = make.indexOf('pinCli(');
  assert.ok(pin > 0 && pin < make.indexOf("run('yarn', ['install']"));
  const docker = readFileSync(
    new URL('../../docker/consumer/Dockerfile', import.meta.url),
    'utf8',
  );
  assert.match(docker, /scripts\/consumer\/pins\.mjs/);
});
