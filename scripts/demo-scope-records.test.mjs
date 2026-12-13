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

test('T-TST-IMG-25 the fixtures write those files, and keep them out of the folders the scanner reads', () => {
  assert.match(fixtures, /SCOPE_RECORDS/);
  const scanned = [...fixtures.matchAll(/path: ([a-z/-]+),/g)].map(m => m[1]);
  assert.ok(scanned.length >= 5);
  for (const r of SCOPE_RECORDS.filter(x => x.repo === 'architecture'))
    for (const dir of scanned)
      assert.ok(
        !r.path.startsWith(`${dir}/`),
        `${r.path} is in scanned ${dir}`,
      );
  // order-service is not discovered, so its files cannot become a second entity
  const config = readFileSync('app-config.yaml', 'utf8');
  assert.ok(!config.includes('acme/order-service'));
});
