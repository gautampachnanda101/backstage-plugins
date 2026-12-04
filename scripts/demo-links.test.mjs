import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseAllDocuments } from 'yaml';

// The demo shows decisions linked to what they are about. A link to something that does not exist would show as a
// warning on the record's page ("relations ... can't be found in the catalog"), so every link must resolve.
const entities = parseAllDocuments(
  readFileSync('examples/examples.yaml', 'utf8'),
)
  .map(d => d.toJSON())
  .filter(Boolean)
  .map(e => `${e.kind}:default/${e.metadata.name}`.toLowerCase());
const fixtures = readFileSync('scripts/build-demo-fixtures.mjs', 'utf8');
const links = [
  ...fixtures.matchAll(
    /'((?:component|system|domain|api|resource):default\/[a-z0-9-]+)'/g,
  ),
].map(m => m[1]);

test('T-TST-IMG-8 every entity a demo decision is for exists in the example catalog', () => {
  assert.ok(links.length > 10);
  for (const link of links)
    assert.ok(
      entities.includes(link),
      `${link} is not in examples/examples.yaml`,
    );
});

test('T-TST-IMG-8 the demo has decisions for a component, a system, a domain, an API and a resource', () => {
  for (const kind of ['component', 'system', 'domain', 'api', 'resource'])
    assert.ok(
      links.some(l => l.startsWith(`${kind}:`)),
      `no demo decision is for a ${kind}`,
    );
});
