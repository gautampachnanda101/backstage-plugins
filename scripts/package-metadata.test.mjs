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
    assert.match(json.name, /^@gautampachnanda101\/plugin-/, folder);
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
      assert.match(name, /^@gautampachnanda101\/plugin-/, folder);
    }
  }
});
