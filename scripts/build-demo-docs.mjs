#!/usr/bin/env node
/*
 * Regenerates examples/techdocs-site (the pre-built TechDocs the demo serves with no build tool) from
 * examples/docs/<name>. Needs Docker, or mkdocs with `--local`.   Usage: ./yarnw demo:docs [--local]
 */
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';

const local = process.argv.includes('--local');
for (const name of readdirSync('examples/docs')) {
  console.log(`Generating docs for ${name}…`);
  execFileSync(
    'node_modules/.bin/techdocs-cli',
    [
      'generate',
      '--source-dir',
      `examples/docs/${name}`,
      '--output-dir',
      `examples/techdocs-site/default/component/${name}`,
      ...(local ? ['--no-docker'] : []),
    ],
    { stdio: 'inherit' },
  );
}
