import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseAllDocuments } from 'yaml';

// The decision-scope examples must stay consistent: the catalog parses, every entity a sample record is for exists,
// and the catalog covers each combination the guide describes (own repo, monorepo, system, domain, API, no repository).
const entities = parseAllDocuments(
  readFileSync('examples/catalog/decision-scopes.yaml', 'utf8'),
)
  .map(d => d.toJSON())
  .filter(Boolean);
const ref = e => `${e.kind}:default/${e.metadata.name}`.toLowerCase();
const refs = new Set(entities.map(ref));
const guide = readFileSync('docs/user-guide/link-decisions.md', 'utf8');
// each `decision-for` value: a one-line list, or a list Prettier wrapped over several lines
const lists = [...guide.matchAll(/^decision-for:\s*(\[[^\]]*\])$/gm)].map(m =>
  [...m[1].matchAll(/'([^']+)'/g)].map(x => x[1]),
);
const used = lists.flat();
const repoOf = e => {
  const v = e.metadata.annotations?.['backstage.io/source-location'];
  return v ? v.match(/github\.com\/([^/]+\/[^/]+)/)?.[1] : undefined;
};

test('T-TST-EX-1 every entity a sample record is for exists in the example catalog', () => {
  assert.ok(used.length >= 8);
  for (const u of used) assert.ok(refs.has(u), `${u} is not in the catalog`);
});

test('T-TST-EX-2 the catalog has a repository of its own per component, a monorepo shared by several, and a component with none', () => {
  const comps = entities.filter(e => e.kind === 'Component');
  const byRepo = new Map();
  for (const c of comps) {
    const r = repoOf(c);
    if (r) byRepo.set(r, [...(byRepo.get(r) ?? []), c.metadata.name]);
  }
  assert.ok([...byRepo.values()].some(v => v.length === 1));
  assert.ok([...byRepo.values()].some(v => v.length >= 3));
  assert.ok(comps.some(c => !repoOf(c)));
});

test('T-TST-EX-3 sample records cover a component, several components, a system, a domain, an API and a resource', () => {
  for (const kind of ['component', 'system', 'domain', 'api', 'resource'])
    assert.ok(
      used.some(u => u.startsWith(`${kind}:`)),
      `no record for a ${kind}`,
    );
  assert.ok(
    lists.some(l => l.filter(u => u.startsWith('component:')).length > 1),
    'no record is for several components',
  );
});

test('T-TST-EX-4 the catalog file holds an ADR or RFC for every sample record in the guide, and each names entities that exist', () => {
  const records = entities.filter(e => e.kind === 'ADR' || e.kind === 'RFC');
  const inFile = records.map(r =>
    [...(r.spec.decisionFor ?? [])].sort().join(','),
  );
  assert.ok(records.some(r => r.kind === 'RFC'));
  assert.ok(records.some(r => !r.spec.decisionFor?.length));
  for (const r of records)
    for (const u of r.spec.decisionFor ?? [])
      assert.ok(
        refs.has(u),
        `${r.metadata.name} names ${u}, which is not in the file`,
      );
  for (const l of lists)
    assert.ok(
      inFile.includes([...l].sort().join(',')),
      `no record in the file is for ${l}`,
    );
});
