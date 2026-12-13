import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const root = new URL('..', import.meta.url).pathname;
const packages = readdirSync(join(root, 'plugins'))
  .filter(folder => existsSync(join(root, 'plugins', folder, 'package.json')))
  .map(folder => ({
    folder,
    json: JSON.parse(
      readFileSync(join(root, 'plugins', folder, 'package.json'), 'utf8'),
    ),
  }));

test('T-TST-REL-5 every package uses our scope and points at this repository', () => {
  assert.ok(packages.length >= 9);
  for (const { folder, json } of packages) {
    assert.match(json.name, /^@gpachnanda\/plugin-/, folder);
    assert.equal(
      json.repository.url,
      'https://github.com/gautampachnanda101/backstage-plugins',
      folder,
    );
    assert.equal(json.repository.directory, `plugins/${folder}`, folder);
    assert.equal(
      json.homepage,
      'https://github.com/gautampachnanda101/backstage-plugins',
      folder,
    );
    assert.equal(
      json.bugs?.url,
      'https://github.com/gautampachnanda101/backstage-plugins/issues',
      folder,
    );
    assert.equal(json.publishConfig.access, 'public', folder);
  }
});

test('T-TST-REL-5 pluginPackages list only our scope', () => {
  for (const { folder, json } of packages) {
    for (const name of json.backstage?.pluginPackages ?? []) {
      assert.match(name, /^@gpachnanda\/plugin-/, folder);
    }
  }
});

test('T-TST-REL-10 the first-publish and trusted-publisher scripts list every published package, and no other', () => {
  const published = packages
    .filter(p => !p.json.private)
    .map(p => p.json.name.replace('@gpachnanda/', ''))
    .sort();
  assert.ok(published.length >= 10);
  for (const script of ['bootstrap-publish.sh', 'trust-publishers.sh']) {
    const text = readFileSync(join(root, 'scripts', script), 'utf8');
    const list = /^PACKAGES=\(\n([\s\S]*?)^\)/m.exec(text);
    assert.ok(list, `${script} has a PACKAGES list`);
    assert.deepEqual(list[1].trim().split(/\s+/).sort(), published, script);
  }
});

test('T-TST-CI-14 a unit test is given 30 seconds, so a slow or busy machine does not fail it (TST-CI-9)', () => {
  const { jest } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  assert.ok(jest.testTimeout >= 30000, `testTimeout is ${jest.testTimeout}`);
});
