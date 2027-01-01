#!/usr/bin/env node
/*
 * Decides whether the consumer test (TST-REL-1) has anything to test in this run (TST-CI-7). The `consumer` check is
 * required on every pull request, so the workflow must always report it. A path filter on the trigger would leave it
 * unreported, and the pull request blocked forever. So the job always runs, and this script says whether to do the work.
 *
 * It writes `run=true|false` to $GITHUB_OUTPUT. Outside a pull request (weekly run, release, manual) it is always true.
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** What the consumer test installs and runs: the plugins, the guide it follows, and its own harness. */
const RELEVANT = [
  /^plugins\//,
  /^docs\/user-guide\//,
  /^scripts\/consumer\//,
  /^docker\/consumer\//,
  /^\.github\/workflows\/consumer\.yml$/,
];

/** A page inside a package (README, CHANGELOG) that the test never runs: Markdown outside a source folder. */
const isPackagePage = f =>
  /^plugins\//.test(f) && f.endsWith('.md') && !/(^|\/)src\//.test(f);

export const needsConsumer = files =>
  files.some(f => !isPackagePage(f) && RELEVANT.some(re => re.test(f)));

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let run = true;
  if (process.env.GITHUB_EVENT_NAME === 'pull_request') {
    // the checked-out commit is the merge of the pull request into its base, so its first parent is the base
    const files = execFileSync(
      'git',
      ['diff', '--name-only', 'HEAD^1', 'HEAD'],
      { encoding: 'utf8' },
    )
      .split('\n')
      .filter(Boolean);
    run = needsConsumer(files);
    console.log(
      run
        ? 'The consumer test runs: this pull request changes what it installs or runs.'
        : 'The consumer test is skipped: nothing it installs or runs changed. The check still reports as passed.',
    );
  }
  if (process.env.GITHUB_OUTPUT)
    appendFileSync(process.env.GITHUB_OUTPUT, `run=${run}\n`);
}
