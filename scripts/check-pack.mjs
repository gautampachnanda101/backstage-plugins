#!/usr/bin/env node
/*
 * Pack check (TST-REL-5). Packs every public package with `yarn pack` and reports what would break an end
 * user's install: no dist folder, a workspace: dependency, test or fixture files, a missing entry point.
 * Usage: node scripts/check-pack.mjs   (run `yarn build:all` first)
 */
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DEP_FIELDS = ['dependencies', 'peerDependencies', 'optionalDependencies'];
const strip = p => p.replace(/^\.\//, '');

function entryTargets(value) {
  if (typeof value === 'string') return [value];
  if (value && typeof value === 'object')
    return Object.values(value).flatMap(entryTargets);
  return [];
}

/** Pure check of one packed package: `manifest` is its package.json, `files` its paths without `package/`. */
export function checkPackage({ manifest, files }) {
  const problems = [];
  const name = manifest.name;
  const set = new Set(files);
  if (!files.some(f => f.startsWith('dist/'))) {
    problems.push(`${name}: the package has no dist folder`);
  }
  for (const field of DEP_FIELDS) {
    for (const [dep, range] of Object.entries(manifest[field] ?? {})) {
      if (String(range).startsWith('workspace:')) {
        problems.push(
          `${name}: ${field} lists ${dep} as ${range}, a workspace: range that npm cannot resolve`,
        );
      }
    }
  }
  for (const f of files) {
    if (
      /\.(test|spec)\./.test(f) ||
      /(^|\/)(fixtures|__fixtures__)\//.test(f)
    ) {
      problems.push(`${name}: ships a test or fixture file: ${f}`);
    }
  }
  const targets = [
    ...['main', 'module', 'types'].map(k => manifest[k]).filter(Boolean),
    ...entryTargets(manifest.exports).filter(t => t.startsWith('./')),
  ];
  for (const t of targets) {
    if (!set.has(strip(t)))
      problems.push(
        `${name}: the entry point ${t} is missing from the package`,
      );
  }
  return problems;
}

function packAndCheck(dir, out) {
  const tgz = join(out, `${readdirSync(out).length}.tgz`);
  execFileSync(
    'node',
    [
      join(process.cwd(), '.yarn/releases/yarn-4.19.0.cjs'),
      'pack',
      '--out',
      tgz,
    ],
    {
      cwd: dir,
      stdio: ['ignore', 'ignore', 'inherit'],
    },
  );
  const list = execFileSync('tar', ['-tzf', tgz], { encoding: 'utf8' })
    .split('\n')
    .filter(l => l && !l.endsWith('/'))
    .map(l => l.replace(/^package\//, ''));
  const manifest = JSON.parse(
    execFileSync('tar', ['-xzOf', tgz, 'package/package.json'], {
      encoding: 'utf8',
    }),
  );
  return checkPackage({ manifest, files: list });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = mkdtempSync(join(tmpdir(), 'pack-check-'));
  const problems = [];
  try {
    for (const folder of readdirSync('plugins')) {
      const dir = join('plugins', folder);
      if (!existsSync(join(dir, 'package.json'))) continue;
      const pj = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
      if (pj.private) continue;
      problems.push(...packAndCheck(dir, out));
    }
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
  if (problems.length) {
    console.error(problems.join('\n'));
    process.exit(1);
  }
  console.log('✓ every package packs cleanly');
}
