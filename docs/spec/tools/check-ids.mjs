#!/usr/bin/env node
/*
 * Spec ID checker (SPEC-STYLE). Fails when:
 *  - a rule or test ID is referenced but never defined
 *  - a test ID is defined twice
 *  - a MUST rule is not covered by any test line
 * Usage: node docs/spec/tools/check-ids.mjs
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const specDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const text = readdirSync(specDir)
  .filter(f => f.endsWith('.md'))
  .map(f => readFileSync(join(specDir, f), 'utf8'))
  .join('\n');

const P = '(?:CNV|COM|NODE|CAT|BE|SCM|CONF|SRCH|FE|MET|TST)';
const all = (re, s = text) => [...s.matchAll(re)].map(m => m[1]);

const rules = new Set(
  all(new RegExp(`\\*\\*(${P}-[A-Z0-9]+-\\d+)\\*\\*`, 'g')),
);
const testDefs = all(/\*\*(T-[A-Z]+-[A-Z0-9]+-\d+)\*\*/g);
const tests = new Set(testDefs);
const ruleRefs = new Set(
  all(new RegExp(`(?<!T-)\\b(${P}-[A-Z0-9]+-\\d+)\\b`, 'g')),
);
const testRefs = new Set(all(/\b(T-[A-Z]+-[A-Z0-9]+-\d+)\b/g));

const covered = new Set();
for (const m of text.matchAll(/\*\*T-[^*]+\*\*([^\n]*)/g)) {
  const line = m[1];
  for (const [, a, b] of line.matchAll(
    new RegExp(`(${P}-[A-Z0-9]+-\\d+)\\s*…\\s*(${P}-[A-Z0-9]+-\\d+)`, 'g'),
  )) {
    const [pa, na] = [
      a.slice(0, a.lastIndexOf('-')),
      +a.slice(a.lastIndexOf('-') + 1),
    ];
    const [pb, nb] = [
      b.slice(0, b.lastIndexOf('-')),
      +b.slice(b.lastIndexOf('-') + 1),
    ];
    if (pa === pb) for (let i = na; i <= nb; i++) covered.add(`${pa}-${i}`);
  }
  for (const id of all(new RegExp(`\\b(${P}-[A-Z0-9]+-\\d+)\\b`, 'g'), line))
    covered.add(id);
}
const must = all(
  /\*\*((?:COM|NODE|CAT|BE|SCM|CONF|SRCH|FE|MET)-[A-Z0-9]+-\d+)\*\* MUST/g,
);

const problems = [
  ...[...ruleRefs]
    .filter(r => !rules.has(r))
    .map(r => `undefined rule reference: ${r}`),
  ...[...testRefs]
    .filter(t => !tests.has(t))
    .map(t => `undefined test reference: ${t}`),
  ...testDefs
    .filter((t, i) => testDefs.indexOf(t) !== i)
    .map(t => `duplicate test id: ${t}`),
  ...must
    .filter(r => !covered.has(r))
    .map(r => `MUST rule without a test: ${r}`),
];

console.log(`rules: ${rules.size}, MUST: ${must.length}, tests: ${tests.size}`);
if (problems.length) {
  problems.forEach(p => console.error(`✗ ${p}`));
  process.exit(1);
}
console.log('✓ spec IDs consistent');
