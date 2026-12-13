import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseAllDocuments } from 'yaml';
import { docsFiles } from './demo-docs-files.mjs';

// TechDocs resolves `dir:./docs/x` against the entity's source location, not against the catalog file. So when a
// component's source location is a demo repository, its documentation has to be inside that repository.
const components = parseAllDocuments(
  readFileSync('examples/examples.yaml', 'utf8'),
)
  .map(d => d.toJSON())
  .filter(e => e?.kind === 'Component');

test('T-TST-IMG-23 the demo repository of every documented component holds the docs its techdocs-ref points at', () => {
  let checked = 0;
  for (const c of components) {
    const ref = c.metadata.annotations?.['backstage.io/techdocs-ref'];
    const source = c.metadata.annotations?.['backstage.io/source-location'];
    const repo = /^url:local:\/\/acme\/([a-z-]+)\/$/.exec(source ?? '')?.[1];
    if (!ref?.startsWith('dir:./') || !repo) continue;
    const dir = ref.slice('dir:./'.length);
    const files = docsFiles(repo);
    assert.ok(files[`${dir}/mkdocs.yml`], `${repo} has no ${dir}/mkdocs.yml`);
    checked += 1;
  }
  assert.ok(checked >= 2, 'expected at least two documented components');
});

test('T-TST-IMG-23 a repository with no docs gets none', () => {
  assert.deepEqual(docsFiles('architecture'), {});
});
