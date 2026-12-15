import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dirArg, fileArg, httpBase, releaseVersion } from './args.mjs';

test('T-TST-ARG-1 a folder argument is made absolute, and one that could be read as an option or is empty is refused', () => {
  assert.equal(dirArg('/app'), '/app');
  assert.match(dirArg('out/app'), /\/out\/app$/);
  assert.equal(dirArg(undefined, '/app'), '/app');
  for (const bad of ['', '-rf', '--path=/x', 'a\0b'])
    assert.throws(() => dirArg(bad), /folder/i, JSON.stringify(bad));
  assert.throws(() => dirArg(undefined), /folder/i);
});

test('T-TST-ARG-2 a file argument must have the expected extension and may not be read as an option', () => {
  assert.match(fileArg('sbom.json', '.json'), /\/sbom\.json$/);
  for (const bad of ['sbom.txt', '-sbom.json', '', undefined, 'a\0.json'])
    assert.throws(() => fileArg(bad, '.json'), /\.json/, String(bad));
});

test('T-TST-ARG-6 a file argument can be confined to a folder, and one that climbs out of it or is absolute elsewhere is refused', () => {
  assert.equal(fileArg('sbom.json', '.json', '/work'), '/work/sbom.json');
  assert.equal(fileArg('out/a.json', '.json', '/work'), '/work/out/a.json');
  assert.equal(fileArg('/work/a.json', '.json', '/work'), '/work/a.json');
  for (const bad of ['../a.json', 'out/../../a.json', '/etc/a.json'])
    assert.throws(() => fileArg(bad, '.json', '/work'), /inside/i, bad);
});

test('T-TST-ARG-3 a release version from the network is a plain version and nothing else', () => {
  assert.equal(releaseVersion('0.9.4'), '0.9.4');
  assert.equal(releaseVersion('1.58.0-next.2'), '1.58.0-next.2');
  for (const bad of [
    '',
    '1.2',
    '1.2.3 --flag',
    '1.2.3;rm',
    '../x',
    undefined,
    7,
  ])
    assert.throws(() => releaseVersion(bad), /version/i, String(bad));
});

test('T-TST-ARG-4 a base address is http or https with a host, and comes back without a trailing slash', () => {
  assert.equal(httpBase('http://localhost:7007/'), 'http://localhost:7007');
  assert.equal(httpBase('http://h:1///'), 'http://h:1');
  assert.equal(
    httpBase('https://backstage.example.com'),
    'https://backstage.example.com',
  );
  for (const bad of [
    'file:///etc/passwd',
    'ftp://x',
    'localhost:7007',
    'not a url',
    '',
    undefined,
  ])
    assert.throws(() => httpBase(bad), /http/i, String(bad));
});
