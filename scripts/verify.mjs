#!/usr/bin/env node
/**
 * Runs the same checks as the `verify` job in .github/workflows/ci.yml, in the same order, and stops at the first
 * failure. Use it before you push, so that CI has nothing left to tell you (CNV-GATE-1).
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const yarn = join(root, '.yarn/releases/yarn-4.19.0.cjs');

/** [label, command, args] */
export const STEPS = [
  ['types', 'tsc'],
  ['lint', 'lint:all'],
  ['docs lint', 'lint:docs'],
  ['dependencies', 'check:deps'],
  ['docs match the code', 'check:docs'],
  ['script tests', 'test:scripts'],
  ['tests and coverage', 'test:all'],
  ['API reports', 'build:api-reports'],
  ['build', 'build:all'],
  ['package contents', 'check:pack'],
].map(([label, script]) => ({ label, script }));

/** The steps that check a page of documentation and nothing else. */
const DOCS_ONLY = ['docs lint', 'docs match the code'];

/** A Markdown page that no test or demo reads: not under a source folder, the examples or the demo repositories. */
const isPlainPage = file =>
  file.endsWith('.md') && !/(^|\/)(src|examples|\.demo)\//.test(file);

/**
 * The steps a push needs (CNV-GATE-1). When every changed file is a plain Markdown page only the documentation checks
 * run; any other change, or a change that cannot be read, runs them all. CI always runs them all.
 */
export function stepsFor(changed) {
  const docsOnly =
    changed !== undefined && changed.length > 0 && changed.every(isPlainPage);
  return docsOnly ? STEPS.filter(s => DOCS_ONLY.includes(s.label)) : STEPS;
}

/** The files this branch changes against what it is pushed to, or against main; undefined when git cannot say. */
function changedFiles() {
  for (const base of ['@{upstream}', 'origin/main']) {
    const r = spawnSync('git', ['diff', '--name-only', `${base}...HEAD`], {
      cwd: root,
      encoding: 'utf8',
      env: checkEnv(process.env),
    });
    if (r.status === 0) return r.stdout.split('\n').filter(Boolean);
  }
  return undefined;
}

/** The major version of Node that .tool-versions asks for (CNV-ENV-1). */
export function wantedNodeMajor(toolVersions) {
  const m = /^nodejs\s+(\d+)/m.exec(toolVersions);
  return m ? Number(m[1]) : undefined;
}

/** The variables git sets for a hook so that it finds the repository. A test that runs git in a temporary folder
 * would otherwise act on the real repository: change its config and add commits to its branch. */
const GIT_REPOSITORY_VARIABLES = [
  'GIT_DIR',
  'GIT_WORK_TREE',
  'GIT_INDEX_FILE',
  'GIT_COMMON_DIR',
  'GIT_PREFIX',
  'GIT_OBJECT_DIRECTORY',
  'GIT_ALTERNATE_OBJECT_DIRECTORIES',
  'GIT_NAMESPACE',
];

/** The environment the checks run in. */
export function checkEnv(env) {
  const clean = { ...env, CI: '1' };
  for (const name of GIT_REPOSITORY_VARIABLES) delete clean[name];
  return clean;
}

function run(command, args) {
  return spawnSync(command, args, {
    cwd: root,
    stdio: 'inherit',
    env: checkEnv(process.env),
  }).status;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const wanted = wantedNodeMajor(
    readFileSync(join(root, '.tool-versions'), 'utf8'),
  );
  const have = Number(process.versions.node.split('.')[0]);
  if (wanted && have !== wanted) {
    // Native modules such as better-sqlite3 are built for one Node version, so run again under the right one.
    console.log(
      `Node ${have} is running, and .tool-versions asks for ${wanted}: running under asdf.`,
    );
    const again = spawnSync(
      'asdf',
      ['exec', 'node', ...process.argv.slice(1)],
      {
        cwd: root,
        stdio: 'inherit',
      },
    );
    if (again.error) {
      console.error(
        `Install Node ${wanted} (asdf install) and run yarn verify again.`,
      );
    }
    process.exit(again.status ?? 1);
  }
  const steps = stepsFor(changedFiles());
  if (steps !== STEPS) {
    console.log(
      '\nOnly Markdown pages changed, so only the documentation checks run here. CI runs every check.',
    );
  }
  for (const { label, script } of steps) {
    console.log(`\n▶ ${label}: yarn ${script}`);
    if (run(process.execPath, [yarn, script]) !== 0) {
      console.error(
        `\n✖ ${label} failed. Fix it, then run \`yarn verify\` again.`,
      );
      process.exit(1);
    }
  }
  console.log('\n▶ API reports are committed');
  if (run('git', ['diff', '--exit-code', '--', '**/report.api.md']) !== 0) {
    console.error(
      '\n✖ The API reports changed. Commit the updated report.api.md files.',
    );
    process.exit(1);
  }
  console.log('\n✔ Everything CI checks has passed.');
}
