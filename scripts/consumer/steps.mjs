import { existsSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
/*
 * Reads the install guide the way the consumer test does (TST-REL-2). Two kinds of fenced block are steps:
 *   ```sh consumer-step                                  a shell command, run in the app folder
 *   ```<lang> consumer-edit file="…" before="…"          insert the block above the first line holding that text
 *   ```<lang> consumer-edit file="…" append              add the block to the end of the file (created if missing)
 * Everything else in the guide is ignored.
 */

/** The edit step that a `consumer-edit` block describes; `line` is the line of its opening fence, for the messages. */
function parseEdit(info, line, code) {
  const file = /\bfile="([^"]+)"/.exec(info)?.[1];
  const before = /\bbefore="([^"]*)"/.exec(info)?.[1];
  const append = /\bappend\b/.test(info.replace(/"[^"]*"/g, ''));
  if (!file) throw new Error(`the edit at line ${line} has no file="…"`);
  if (Boolean(before) === append) {
    throw new Error(
      `the edit at line ${line} needs exactly one of before="…" or append`,
    );
  }
  return { type: 'edit', file, before, append, code };
}

/** Returns the steps of a Markdown document, in order. */
export function extractSteps(markdown) {
  const lines = markdown.split('\n');
  const steps = [];
  for (let i = 0; i < lines.length; i++) {
    const open = /^(`{3,})(\S*)\s*(.*)$/.exec(lines[i]);
    if (!open) continue;
    const [, fence, , info] = open;
    const start = i + 1;
    let end = start;
    while (end < lines.length && lines[end] !== fence) end++;
    if (end >= lines.length)
      throw new Error(
        `a code block that starts at line ${i + 1} is not closed`,
      );
    const code = lines.slice(start, end).join('\n');
    i = end;
    if (/^consumer-step\b/.test(info)) {
      steps.push({ type: 'sh', code });
    } else if (/^consumer-edit\b/.test(info)) {
      steps.push(parseEdit(info, start, code));
    }
  }
  return steps;
}

/** The new content of a file after an edit step. `content` is undefined when the file does not exist yet. */
export function applyEdit(content, step) {
  const block = step.code.endsWith('\n') ? step.code : `${step.code}\n`;
  if (step.append) {
    if (!content) return block;
    return `${content.endsWith('\n') ? content : `${content}\n`}${block}`;
  }
  const lines = content.split('\n');
  const at = lines.findIndex(l => l.includes(step.before));
  if (at < 0) throw new Error(`the text "${step.before}" is not in the file`);
  lines.splice(at, 0, ...block.slice(0, -1).split('\n'));
  return lines.join('\n');
}

/** Optional guide pages the image builder can add on top of install.md (TST-IMG-8). */
const EXTRAS = {
  'tech-insights': 'docs/user-guide/tech-insights.md',
  search: 'docs/user-guide/search.md',
  cryptography: 'docs/user-guide/cryptography.md',
  confluence: 'docs/user-guide/confluence.md',
  architecture: 'docs/user-guide/architecture.md',
  // the demo image only: the Topologue modules for Tech Insights and search, which need both installed first
  'demo-topologue': 'docker/demo/topologue-modules.md',
  // the demo image only: lets plugins that read through Backstage's URL reader see the demo repositories
  'demo-readers': 'docker/demo/local-readers.md',
};

/** The guide pages for the extras named in `CONSUMER_EXTRAS` (comma separated); none when it is unset. */
export function extraGuides(names) {
  return (names ?? '')
    .split(',')
    .map(n => n.trim())
    .filter(Boolean)
    .map(n => {
      if (!EXTRAS[n]) throw new Error(`unknown extra "${n}"`);
      return EXTRAS[n];
    });
}

/** The npm scope of our packages. A test compares it with every plugin's package.json, so a rename cannot drift. */
export const NPM_SCOPE = 'gpachnanda';

/**
 * The .yarnrc.yml for a pre-release run: our scope comes from the throw-away registry, everything else from the
 * default one. The stock file may already set a minimum package age. Packages published seconds ago are younger
 * than that, so it is lowered for this run only.
 */
export function registryRc(stock, registry) {
  const host = new URL(registry).hostname;
  const lowered = /^npmMinimalAgeGate:/m.test(stock)
    ? stock.replace(/^npmMinimalAgeGate:.*$/m, 'npmMinimalAgeGate: 0')
    : `${stock}\nnpmMinimalAgeGate: 0\n`;
  return `${lowered}\nunsafeHttpWhitelist:\n  - ${host}\nnpmScopes:\n  ${NPM_SCOPE}:\n    npmRegistryServer: "${registry}"\n`;
}

/**
 * Deletes our own packages from a Yarn cache folder and returns their file names. The cache is kept between
 * runs, but our packages are published again on every run under the same version, so a cached copy would be a
 * stale build and the test would pass on code that is no longer there (TST-REL-7).
 */
export function dropOwnPackages(cacheDir) {
  if (!existsSync(cacheDir)) return [];
  const gone = readdirSync(cacheDir).filter(f =>
    f.startsWith(`@${NPM_SCOPE}-`),
  );
  for (const f of gone) rmSync(join(cacheDir, f), { force: true });
  return gone;
}
