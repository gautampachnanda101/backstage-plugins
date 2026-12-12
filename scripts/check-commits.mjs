#!/usr/bin/env node
/**
 * The one place that says what a good commit message is (CNV-GIT-1 to CNV-GIT-4). The `commit-msg` hook, the CI
 * `commits` job and the branch ruleset all use it. No package is needed.
 *
 *   node scripts/check-commits.mjs --file <path>            a message file (the hook)
 *   node scripts/check-commits.mjs --title "<title>"        a pull request title
 *   node scripts/check-commits.mjs --range <base>..<head>   every commit in a range
 *   add --no-sign-off to leave out the sign-off check (Dependabot)
 *   add --no-title-limit to leave the length limit off a pull request title (Dependabot, whose group titles are long)
 *   add --no-body-width to leave the 72-character limit off the body lines (Dependabot, whose package lists are long)
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const TYPES = [
  'feat',
  'fix',
  'refactor',
  'perf',
  'docs',
  'test',
  'build',
  'ci',
  'chore',
  'revert',
];
const FORM = new RegExp(
  `^(${TYPES.join('|')})(\\([a-z0-9][a-z0-9/_.-]*\\))?(!)?: (\\S.*)$`,
);
const SHAPE =
  'type(scope): summary, for example "fix(auth): reject expired refresh tokens"';
const SUBJECT_MAX = 72;
const BODY_MAX = 72;

// Words that end like a past tense or a participle but are plain verbs or nouns.
const ED_OK = new Set([
  'embed',
  'speed',
  'need',
  'feed',
  'seed',
  'proceed',
  'succeed',
  'exceed',
  'bleed',
  'breed',
  'shed',
  'shred',
  'bed',
  'red',
]);
const ING_OK = new Set([
  'bring',
  'string',
  'ring',
  'sing',
  'spring',
  'swing',
  'cling',
  'fling',
  'sting',
  'wring',
  'ping',
  'sling',
]);
const S_OK = new Set(['alias', 'canvas', 'bias', 'bus', 'gas', 'lens']);

/** Whether the first word of the summary reads as the imperative ("add"), not "added", "adding" or "adds". */
function imperative(summary) {
  const word = summary.split(/\s+/)[0].toLowerCase();
  if (word.length > 3 && word.endsWith('ed') && !ED_OK.has(word)) return false;
  if (word.length > 4 && word.endsWith('ing') && !ING_OK.has(word))
    return false;
  if (
    word.length > 3 &&
    word.endsWith('s') &&
    !/(ss|us|is|os)$/.test(word) &&
    !S_OK.has(word)
  )
    return false;
  return true;
}

const problem = (rule, message) => ({ rule, message });

/** The problems with a pull request title or a commit's first line: an empty list means it is fine. */
function checkSubject(subject, { limit = true } = {}) {
  const m = FORM.exec(subject);
  if (!m)
    return [
      problem(
        'form',
        `The first line must be ${SHAPE}. Types: ${TYPES.join(', ')}.`,
      ),
    ];
  const out = [];
  const summary = m[4];
  if (limit && subject.length > SUBJECT_MAX) {
    out.push(
      problem(
        'length',
        `The first line is ${subject.length} characters; the limit is ${SUBJECT_MAX}.`,
      ),
    );
  }
  if (/^[A-Z]/.test(summary))
    out.push(
      problem('lower-case', 'The summary starts with a lower case letter.'),
    );
  if (summary.endsWith('.'))
    out.push(problem('full-stop', 'The summary has no full stop at the end.'));
  if (!imperative(summary)) {
    out.push(
      problem(
        'imperative',
        'The summary is in the imperative: "add a check", not "added", "adding" or "adds".',
      ),
    );
  }
  return out;
}

/** A pull request title, which a squash merge writes as the commit (CNV-GIT-3). */
export function checkTitle(title, { limit = true } = {}) {
  return checkSubject(title.trim(), { limit });
}

/** The problems with a whole commit message. `signOff: false` leaves out the sign-off check, `bodyWidth: false` the body width. */
export function checkMessage(
  message,
  { signOff = true, bodyWidth = true } = {},
) {
  // git strips comment lines before it stores a message
  const lines = message.split('\n').filter(l => !l.startsWith('#'));
  while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
  const subject = lines[0] ?? '';
  if (/^Merge /.test(subject) || /^Revert "/.test(subject)) return [];
  const out = checkSubject(subject);
  if (out.some(p => p.rule === 'form')) return out;
  if (lines.length > 1 && lines[1].trim() !== '') {
    out.push(
      problem(
        'blank-line',
        'Leave a blank line between the first line and the body.',
      ),
    );
  }
  const trailer = /^[A-Za-z][A-Za-z-]*: /;
  const long = lines
    .slice(1)
    .filter(
      l =>
        bodyWidth &&
        l.length > BODY_MAX &&
        !l.includes('://') &&
        !/^( {4}|\t)/.test(l) &&
        !trailer.test(l),
    );
  if (long.length)
    out.push(
      problem(
        'body-width',
        `Wrap the body at ${BODY_MAX} characters (${long.length} longer line${
          long.length === 1 ? '' : 's'
        }).`,
      ),
    );
  if (signOff && !lines.some(l => /^Signed-off-by: .+ <.+>$/.test(l))) {
    out.push(
      problem(
        'sign-off',
        'Sign off the commit with `git commit -s` (a Signed-off-by line).',
      ),
    );
  }
  return out;
}

function report(label, problems) {
  for (const p of problems) console.error(`  ${label}: ${p.message}`);
  return problems.length;
}

function main(argv) {
  const arg = name => argv[argv.indexOf(name) + 1];
  const signOff = !argv.includes('--no-sign-off');
  const bodyWidth = !argv.includes('--no-body-width');
  let bad = 0;
  if (argv.includes('--file')) {
    bad += report(
      'commit message',
      checkMessage(readFileSync(arg('--file'), 'utf8'), {
        signOff,
        bodyWidth,
      }),
    );
  }
  if (argv.includes('--title'))
    bad += report(
      'pull request title',
      checkTitle(arg('--title'), { limit: !argv.includes('--no-title-limit') }),
    );
  if (argv.includes('--range')) {
    const run = args => execFileSync('git', args, { encoding: 'utf8' });
    for (const sha of run(['log', '--no-merges', '--format=%H', arg('--range')])
      .split('\n')
      .filter(Boolean)) {
      const problems = checkMessage(run(['log', '-1', '--format=%B', sha]), {
        signOff,
        bodyWidth,
      });
      if (problems.length)
        console.error(
          `${sha.slice(0, 8)} ${run(['log', '-1', '--format=%s', sha]).trim()}`,
        );
      bad += report('  ', problems);
    }
  }
  if (bad) {
    console.error(
      `\n${bad} problem(s). A good message: ${SHAPE}. See CNV-GIT-1 in docs/spec/00-conventions.md.`,
    );
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main(process.argv.slice(2));
