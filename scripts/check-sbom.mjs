#!/usr/bin/env node
/*
 * Checks the SBOM that CI builds (TST-CI-5, ADR014 §10): a CycloneDX document that lists real components. A generator
 * that cannot read the lockfile still exits cleanly with an empty document, so the pipeline would publish nothing and
 * say nothing. This makes that a failure.
 *
 *   node scripts/check-sbom.mjs <sbom.cdx.json>
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, sep } from 'node:path';
import { fileArg } from './lib/args.mjs';

/** The reasons a parsed SBOM is not good enough. An empty list means it is. */
export function checkSbom(sbom) {
  if (!sbom || typeof sbom !== 'object')
    return ['The SBOM is not a JSON object.'];
  const out = [];
  if (sbom.bomFormat !== 'CycloneDX')
    out.push(`The SBOM is not CycloneDX (bomFormat is "${sbom.bomFormat}").`);
  if (!sbom.specVersion) out.push('The SBOM has no specVersion.');
  const components = Array.isArray(sbom.components) ? sbom.components : [];
  if (!components.length) out.push('The SBOM has no components.');
  else if (!components.some(c => String(c.name).startsWith('@backstage/')))
    out.push(
      'The SBOM lists no @backstage/ package, so the lockfile was probably not read.',
    );
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    // the file must be inside the folder the command runs in (and have the extension fileArg checks)
    const root = process.cwd() + sep;
    const file = resolve(fileArg(process.argv[2], '.json'));
    if (!file.startsWith(root))
      throw new Error(`The file must be inside ${root}, not ${file}.`);
    const problems = checkSbom(JSON.parse(readFileSync(file, 'utf8')));
    for (const p of problems) console.error(`check-sbom: ${p}`);
    process.exitCode = problems.length ? 1 : 0;
  } catch (e) {
    console.error(`check-sbom: ${e.message}`);
    process.exitCode = 1;
  }
}
