import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parse } from 'yaml';

const config = parse(
  readFileSync(new URL('../app-config.yaml', import.meta.url), 'utf8'),
);

test('T-CNV-APP-1 the dev app does not load the Random Joke widget, which calls a third-party API', () => {
  const entry = config.app.extensions.find(
    e => typeof e === 'object' && 'home-page-widget:home/random-joke' in e,
  );
  assert.ok(entry, 'the widget is listed');
  assert.equal(entry['home-page-widget:home/random-joke'], false);
});

test('T-CNV-APP-2 the dev app loads every example catalog file, so `yarn dev` shows the examples', () => {
  const targets = config.catalog.locations.map(l => l.target);
  for (const file of [
    'examples/examples.yaml',
    'examples/catalog/decision-scopes.yaml',
  ]) {
    assert.ok(
      targets.some(t => t.endsWith(file)),
      `${file} is listed under catalog.locations`,
    );
  }
});

test("T-CNV-APP-3 this project's own ADRs are read as an example repository", () => {
  const repo = config.decisionRecords.discovery.repos.find(
    r =>
      typeof r === 'object' &&
      r.url === 'https://github.com/gautampachnanda101/backstage-plugins',
  );
  assert.ok(repo, 'listed under discovery.repos');
  assert.equal(repo.config.records[0].path, 'docs/architecture-decisions');
  const fetched = JSON.parse(
    readFileSync(
      new URL('../examples/example-repos.json', import.meta.url),
      'utf8',
    ),
  );
  assert.ok(
    fetched.repos.some(
      r => r.owner === 'gautampachnanda101' && r.name === 'backstage-plugins',
    ),
  );
});

test('T-CNV-APP-4b the Rust example reads only the RFC files, not translations or parts in their folders', () => {
  const repo = config.decisionRecords.discovery.repos.find(
    r => typeof r === 'object' && r.url === 'https://github.com/rust-lang/rfcs',
  );
  assert.equal(repo.config.records[0].path, 'text/*.md');
});

test('T-CNV-APP-6 the demo reads proposals from Node, Kotlin and Go too, each fetched and each scoped to its record files', () => {
  const fetched = JSON.parse(
    readFileSync(
      new URL('../examples/example-repos.json', import.meta.url),
      'utf8',
    ),
  );
  const expected = {
    'nodejs/node-eps': '0[0-9][1-9]-*.md',
    'Kotlin/KEEP': 'proposals/*.md',
    'golang/proposal': 'design/*.md',
  };
  for (const [slug, path] of Object.entries(expected)) {
    const repo = config.decisionRecords.discovery.repos.find(
      r => typeof r === 'object' && r.url === `https://github.com/${slug}`,
    );
    assert.ok(repo, `${slug} listed under discovery.repos`);
    assert.equal(repo.config.records[0].kind, 'RFC', slug);
    assert.equal(repo.config.records[0].path, path, slug);
    const [owner, name] = slug.split('/');
    assert.ok(
      fetched.repos.some(r => r.owner === owner && r.name === name),
      `${slug} is fetched by demo:prepare`,
    );
  }
});
