import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const makefile = readFileSync(new URL('../Makefile', import.meta.url), 'utf8');
const pkg = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
);
const targets = [...makefile.matchAll(/^([a-zA-Z0-9_.-]+):.*## (.+)$/gm)].map(
  m => ({
    name: m[1],
    help: m[2],
  }),
);

test('T-CNV-ENV-4 every target has a one-line description, and help is the default', () => {
  assert.ok(targets.length >= 20);
  for (const t of targets)
    assert.ok(t.help.trim().length > 8, `${t.name} needs a description`);
  assert.match(makefile, /^\.DEFAULT_GOAL := help$/m);
});

test('T-CNV-ENV-4 every target is declared phony, and runs a yarn script that exists', () => {
  const phony = new Set(
    [...makefile.matchAll(/^\.PHONY: (.+)$/gm)].flatMap(m => m[1].split(/\s+/)),
  );
  for (const t of targets)
    assert.ok(phony.has(t.name), `${t.name} is not .PHONY`);
  for (const m of makefile.matchAll(/@\$\(YARN\) ([\w:-]+)/g)) {
    assert.ok(
      pkg.scripts[m[1]] || ['install', 'changeset', 'clean'].includes(m[1]),
      `yarn ${m[1]} does not exist`,
    );
  }
});

test('T-CNV-ENV-4 make help lists every target, with no colour codes when the output is not a terminal', () => {
  const r = spawnSync('make', ['help'], {
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '' },
  });
  assert.equal(r.status, 0);
  assert.doesNotMatch(r.stdout, /\x1b\[/);
  for (const t of targets)
    assert.match(r.stdout, new RegExp(`\\b${t.name}\\b`));
});

test('T-CNV-ENV-4 NO_COLOR keeps colour off', () => {
  const r = spawnSync('make', ['help'], {
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1' },
  });
  assert.doesNotMatch(r.stdout, /\x1b\[/);
});
