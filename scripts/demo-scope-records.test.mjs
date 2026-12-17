import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse, parseAllDocuments } from 'yaml';
import { SCOPE_RECORDS } from './demo-scope-records.mjs';

const fixtures = readFileSync('scripts/build-demo-fixtures.mjs', 'utf8');

// the folders the architecture repository's own settings list, by id
const central = new Map(
  [...fixtures.matchAll(/\{ id: ([\w-]+), kind: \w+, path: ([\w/-]+),/g)].map(
    m => [m[2], m[1]],
  ),
);

/** The name the scanner gives a record: repository, settings id (none for the default layout), kind, number. */
const scannedName = r => {
  const dir = r.path.slice(0, r.path.lastIndexOf('/'));
  const number = r.path.slice(dir.length + 1).match(/^\d{4}/)?.[0];
  const id = r.repo === 'architecture' ? `${central.get(dir)}-` : '';
  return `${r.repo}-${id}${r.kind.toLowerCase()}-${number}`;
};

test('T-TST-IMG-25 every record of the scopes examples is a file the scanner reads, under the name it gets', () => {
  assert.equal(SCOPE_RECORDS.length, 9);
  for (const r of SCOPE_RECORDS) {
    const dir = r.path.slice(0, r.path.lastIndexOf('/'));
    if (r.repo === 'architecture')
      assert.ok(central.has(dir), `${dir} is not in the settings`);
    else assert.equal(dir, 'docs/adr');
    assert.equal(r.name, scannedName(r));
  }
  assert.match(fixtures, /SCOPE_RECORDS/);
});

test('T-TST-IMG-25 the demo and the end-to-end run scan the repositories that hold them', () => {
  for (const file of ['app-config.yaml', 'config/e2e.yaml']) {
    const repos = parse(
      readFileSync(file, 'utf8'),
    ).decisionRecords.discovery.repos.map(r => r.url ?? r);
    for (const r of SCOPE_RECORDS)
      assert.ok(
        repos.includes(`https://github.com/acme/${r.repo}`),
        `${file} does not scan ${r.repo}`,
      );
  }
});

test('T-TST-IMG-25 the scopes catalog declares no record itself, so none is there twice', () => {
  const declared = parseAllDocuments(
    readFileSync('examples/catalog/decision-scopes.yaml', 'utf8'),
  )
    .map(d => d.toJSON())
    .filter(e => e && (e.kind === 'ADR' || e.kind === 'RFC'));
  assert.deepEqual(declared, []);
});
