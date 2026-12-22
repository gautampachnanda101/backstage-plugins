import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseAllDocuments } from 'yaml';
import { SCOPE_RECORDS } from './demo-scope-records.mjs';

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

test('T-TST-EX-4 there is a record file for every sample record in the guide, and each names entities of the catalog', () => {
  const inFiles = SCOPE_RECORDS.map(r => [...r.decisionFor].sort().join(','));
  assert.ok(SCOPE_RECORDS.some(r => r.kind === 'RFC'));
  assert.ok(SCOPE_RECORDS.some(r => !r.decisionFor.length));
  for (const r of SCOPE_RECORDS)
    for (const u of r.decisionFor)
      assert.ok(refs.has(u), `${r.name} names ${u}, which is not in the file`);
  for (const l of lists)
    assert.ok(
      inFiles.includes([...l].sort().join(',')),
      `no record file is for ${l}`,
    );
  // each path the guide shows is a real record file
  for (const [, repo, path] of guide.matchAll(
    /^# acme\/([\w-]+)\s+(\S+\.md)/gm,
  ))
    assert.ok(
      SCOPE_RECORDS.some(r => r.repo === repo && r.path === path),
      `the guide shows ${repo} ${path}, which is not written`,
    );
});

// Every example component shows a cryptography bill of materials, so the Cryptography tab can be tried on any of them.
test('T-TST-EX-5 every component of the example catalog names a CBOM that the demo repositories hold, and the CBOMs differ', async () => {
  const { DEMO_CBOMS } = await import('./demo-cboms.mjs');
  const held = new Map(DEMO_CBOMS.map(c => [`${c.repo}/${c.path}`, c]));
  const comps = entities.filter(e => e.kind === 'Component');
  const named = new Set();
  for (const c of comps) {
    const loc = c.metadata.annotations?.['cbom.backstage.io/location'];
    const m = /^local:\/\/acme\/([^/]+)\/(.+\.json)$/.exec(loc ?? '');
    assert.ok(
      m,
      `${c.metadata.name} has no local://acme/<repo>/<path>.json CBOM location`,
    );
    assert.ok(held.has(`${m[1]}/${m[2]}`), `${loc} is not written by the demo`);
    named.add(`${m[1]}/${m[2]}`);
  }
  for (const key of held.keys())
    assert.ok(named.has(key), `${key} is written but no component names it`);
  // components that share a monorepo still get a file of their own
  assert.equal(named.size, comps.length);
  for (const { text, repo, path } of DEMO_CBOMS) {
    const doc = JSON.parse(text);
    assert.equal(doc.bomFormat, 'CycloneDX', `${repo}/${path}`);
    assert.equal(doc.specVersion, '1.6', `${repo}/${path}`);
    const assets = doc.components.filter(a => a.type === 'cryptographic-asset');
    assert.ok(assets.length >= 3, `${repo}/${path} has too few assets`);
    for (const a of assets)
      assert.ok(a.evidence.occurrences.length >= 1, `${a.name} has no place`);
  }
  const all = DEMO_CBOMS.map(c => c.text).join('\n');
  for (const word of [
    'SHA-1',
    'TLSv1.1',
    'RSA-2048',
    'ML-KEM-768',
    'AES-256-GCM',
  ])
    assert.ok(all.includes(`"${word}"`), `no example shows ${word}`);
  assert.ok(new Set(DEMO_CBOMS.map(c => c.text)).size === DEMO_CBOMS.length);
});
