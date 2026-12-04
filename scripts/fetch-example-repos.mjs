#!/usr/bin/env node
/*
 * Makes shallow, sparse clones of the public example repositories listed in examples/example-repos.json
 * into .demo/repos/<owner>/<name>. Re-running updates them. Only the listed paths are checked out.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const spec = JSON.parse(
  readFileSync(join(root, 'examples/example-repos.json'), 'utf8'),
);
const git = (cwd, ...args) =>
  execFileSync('git', args, {
    cwd,
    stdio: ['ignore', 'pipe', 'inherit'],
  }).toString();

for (const r of spec.repos) {
  const dir = join(root, '.demo/repos', r.owner, r.name);
  if (existsSync(join(dir, '.git'))) {
    console.log(`↻ ${r.owner}/${r.name}`);
    git(
      dir,
      'fetch',
      '--depth',
      String(spec.depth),
      '--filter=blob:none',
      'origin',
      r.branch,
    );
    git(dir, 'checkout', '--quiet', '-f', 'FETCH_HEAD');
    continue;
  }
  console.log(`⬇ ${r.owner}/${r.name} (${r.paths.join(', ')})`);
  mkdirSync(dir, { recursive: true });
  git(dir, 'init', '--quiet');
  git(
    dir,
    'remote',
    'add',
    'origin',
    `https://github.com/${r.owner}/${r.name}.git`,
  );
  git(dir, 'sparse-checkout', 'set', ...r.paths);
  git(
    dir,
    'fetch',
    '--depth',
    String(spec.depth),
    '--filter=blob:none',
    'origin',
    r.branch,
  );
  git(dir, 'checkout', '--quiet', 'FETCH_HEAD');
}
console.log('✓ example repositories ready in .demo/repos');
