import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseAllDocuments } from 'yaml';
import { SCOPE_RECORDS, sourceLocation } from './demo-scope-records.mjs';

const entities = parseAllDocuments(
  readFileSync('examples/catalog/decision-scopes.yaml', 'utf8'),
)
  .map(d => d.toJSON())
  .filter(e => e && (e.kind === 'ADR' || e.kind === 'RFC'));
const fixtures = readFileSync('scripts/build-demo-fixtures.mjs', 'utf8');

test('T-TST-IMG-25 every ADR and RFC entity of the scopes catalog names the file that holds it', () => {
  assert.equal(entities.length, SCOPE_RECORDS.length);
  for (const e of entities) {
    const r = SCOPE_RECORDS.find(x => x.name === e.metadata.name);
    assert.ok(r, `${e.metadata.name} has no file`);
    const a = e.metadata.annotations;
    assert.equal(
      a['decisions.backstage.io/source-location'],
      sourceLocation(r),
    );
    assert.equal(a['decisions.backstage.io/repo'], `acme/${r.repo}`);
    assert.equal(e.metadata.title, r.title);
    assert.equal(e.kind, r.kind);
    assert.equal(e.spec.status, r.status);
    assert.deepEqual(e.spec.decisionFor ?? [], r.decisionFor);
  }
});

test('T-TST-IMG-25 the fixtures write those files, and keep them out of every folder the scanner reads', () => {
  assert.match(fixtures, /SCOPE_RECORDS/);
  // A repository is scanned wherever a catalog component names it as its source location, so no file may be in a
  // folder that is scanned by default, or in one that the architecture repository's own settings list.
  const defaults = readFileSync(
    'plugins/decision-records-common/src/repoConfig/defaults.ts',
    'utf8',
  );
  const scanned = [
    ...[...defaults.matchAll(/path: '([^']+)'/g)].map(m => m[1]),
    ...[...fixtures.matchAll(/path: ([a-z/-]+),/g)].map(m => m[1]),
  ];
  assert.ok(scanned.length >= 14);
  for (const r of SCOPE_RECORDS)
    for (const dir of scanned)
      assert.ok(
        !r.path.startsWith(`${dir}/`),
        `${r.path} is in the scanned folder ${dir}`,
      );
});
