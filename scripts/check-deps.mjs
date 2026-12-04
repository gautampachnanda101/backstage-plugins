#!/usr/bin/env node
/*
 * Dependency guard (ADR019, CNV-DEP-5..7).
 * For every plugins/<pkg>/package.json runtime dependency:
 *   - @backstage/* and workspace (workspace:*) deps are always allowed
 *   - otherwise it must be in dependency-allowlist.json (or licenseGated, only in its optional module)
 *   - installed license must be in allowedLicenses (dual licenses: one allowed option suffices)
 *   - the package must not declare install scripts or native build files
 * Exit code 1 on any violation.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const allow = JSON.parse(
  readFileSync(join(root, 'dependency-allowlist.json'), 'utf8'),
);
const allowed = new Set(allow.allowedLicenses);
const problems = [];

const licenseOk = lic => {
  if (!lic || typeof lic !== 'string') return false;
  return lic
    .replace(/[()]/g, '')
    .split(/\s+OR\s+/i)
    .some(l => allowed.has(l.trim()));
};

const pluginsDir = join(root, 'plugins');
const pkgs = existsSync(pluginsDir) ? readdirSync(pluginsDir) : [];
for (const dir of pkgs) {
  const pjPath = join(pluginsDir, dir, 'package.json');
  if (!existsSync(pjPath)) continue;
  const pj = JSON.parse(readFileSync(pjPath, 'utf8'));
  const role = pj.backstage?.role ?? '';
  const isFrontend = role.startsWith('frontend');
  for (const [name, range] of Object.entries(pj.dependencies ?? {})) {
    if (
      name.startsWith('@backstage/') ||
      name.startsWith('@backstage-community/') ||
      String(range).startsWith('workspace:')
    )
      continue;
    if (name.startsWith('@types/')) continue;
    const gated = allow.licenseGated?.[name];
    const entry = allow.packages[name];
    if (gated) {
      if (!/diagrams-(d2|bpmn)$/.test(dir))
        problems.push(
          `${pj.name}: license-gated "${name}" is only allowed in its optional module`,
        );
      continue;
    }
    if (!entry) {
      problems.push(
        `${pj.name}: "${name}" is not in dependency-allowlist.json`,
      );
      continue;
    }
    if (entry.frontendOnly && !isFrontend)
      problems.push(`${pj.name}: "${name}" is frontend-only`);
    if (entry.backendOnly && isFrontend)
      problems.push(`${pj.name}: "${name}" is backend-only`);
    const depPj = join(root, 'node_modules', name, 'package.json');
    if (!existsSync(depPj)) {
      problems.push(
        `${pj.name}: "${name}" is not installed (run yarn install)`,
      );
      continue;
    }
    const dep = JSON.parse(readFileSync(depPj, 'utf8'));
    const lic =
      typeof dep.license === 'string'
        ? dep.license
        : dep.license?.type ?? dep.licenses?.map(l => l.type).join(' OR ');
    if (!licenseOk(lic))
      problems.push(`${pj.name}: "${name}" has disallowed license "${lic}"`);
    const scripts = dep.scripts ?? {};
    for (const s of ['preinstall', 'install', 'postinstall'])
      if (scripts[s])
        problems.push(`${pj.name}: "${name}" declares an ${s} script`);
    if (
      dep.gypfile ||
      existsSync(join(root, 'node_modules', name, 'binding.gyp'))
    )
      problems.push(`${pj.name}: "${name}" builds a native addon`);
  }
}

if (problems.length) {
  problems.forEach(p => console.error(`✗ ${p}`));
  process.exit(1);
}
console.log(`✓ dependencies OK (${pkgs.length} packages checked)`);
