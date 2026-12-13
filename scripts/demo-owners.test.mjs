import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseAllDocuments } from 'yaml';

// An owner that is not in the catalog shows on the entity page as "relations ... can't be found in the catalog".
const docs = parseAllDocuments(
  readFileSync('examples/catalog/decision-scopes.yaml', 'utf8'),
)
  .map(d => d.toJSON())
  .filter(Boolean);
const OWNED = ['Domain', 'System', 'Component', 'API', 'Resource'];
const groups = new Set(
  docs
    .filter(e => e.kind === 'Group')
    .map(e => `group:default/${e.metadata.name}`),
);

test('T-TST-IMG-24 every owner named in the scopes catalog is a Group defined in it', () => {
  const owners = docs
    .filter(e => OWNED.includes(e.kind))
    .map(e => e.spec?.owner);
  assert.ok(owners.length > 10);
  for (const owner of owners)
    assert.ok(groups.has(owner), `${owner} is not defined as a Group`);
});
