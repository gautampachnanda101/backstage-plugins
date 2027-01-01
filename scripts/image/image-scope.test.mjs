import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { imageNeeded, withoutReleaseFields } from './image-scope.mjs';

const pkg = (version, extra = {}) =>
  JSON.stringify({ name: 'x', version, ...extra });
const reader = map => (which, file) => map[`${which}:${file}`];

test('T-TST-IMG-36 pages alone do not need an image', () => {
  assert.equal(
    imageNeeded(['README.md', 'plugins/a/CHANGELOG.md'], reader({})),
    false,
  );
});

test('T-TST-IMG-36 a raised version and our own ranges do not need an image', () => {
  const read = reader({
    'old:plugins/a/package.json': pkg('1.0.0', {
      dependencies: { '@gpachnanda/b': '^1.0.0', zod: '^3' },
    }),
    'new:plugins/a/package.json': pkg('1.0.1', {
      dependencies: { '@gpachnanda/b': '^1.0.1', zod: '^3' },
    }),
  });
  assert.equal(
    imageNeeded(['plugins/a/package.json', 'a/CHANGELOG.md'], read),
    false,
  );
});

test('T-TST-IMG-36 any other change needs an image, and so does a change that cannot be read', () => {
  const read = reader({
    'old:plugins/a/package.json': pkg('1.0.0', { dependencies: { zod: '^3' } }),
    'new:plugins/a/package.json': pkg('1.0.1', { dependencies: { zod: '^4' } }),
    'old:plugins/b/package.json': pkg('1.0.0'),
    'new:plugins/b/package.json': pkg('1.0.0', { homepage: 'https://x' }),
    'old:plugins/c/package.json': 'not json',
    'new:plugins/c/package.json': 'not json',
  });
  assert.equal(imageNeeded(['plugins/a/package.json'], read), true);
  assert.equal(imageNeeded(['plugins/b/package.json'], read), true);
  assert.equal(imageNeeded(['plugins/c/package.json'], read), true);
  assert.equal(imageNeeded(['plugins/d/package.json'], read), true);
  assert.equal(
    imageNeeded(['README.md', 'plugins/a/src/index.ts'], read),
    true,
  );
  assert.equal(imageNeeded(['docker/demo/Dockerfile'], read), true);
  assert.equal(imageNeeded(['docs/diagram.svg'], read), true);
});

test('T-TST-IMG-36 only the version and our own ranges are left out of the comparison', () => {
  assert.deepEqual(
    withoutReleaseFields({
      version: '1',
      dependencies: { '@gpachnanda/b': '1', zod: '3' },
      files: ['dist'],
    }),
    { dependencies: { zod: '3' }, files: ['dist'] },
  );
});

test('T-TST-IMG-36 the plan job decides, and the image job waits for that decision', () => {
  const release = readFileSync(
    new URL('../../.github/workflows/release.yml', import.meta.url),
    'utf8',
  );
  assert.match(release, /node scripts\/image\/image-scope\.mjs/);
  assert.match(release, /image: \$\{\{ steps\.image\.outputs\.image \}\}/);
  const job = release.slice(release.indexOf('\n  image:'));
  assert.match(job, /needs\.plan\.outputs\.image == 'true'/);
});
