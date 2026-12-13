import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const STABLE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

const parts = v => v.split('.').map(BigInt);

function increased(from, to) {
  const a = parts(from);
  const b = parts(to);
  const i = b.findIndex((n, k) => n !== a[k]);
  if (i === -1) return false;
  if (b[i] < a[i])
    throw new Error(`The version must increase (${from} to ${to})`);
  return true;
}

/**
 * Which packages to publish: those whose stable X.Y.Z version is higher than in the previous push (REL-1, REL-2).
 * A package that did not exist before counts as 0.0.0. Private packages are never published.
 */
export function releasePlan(before, current) {
  const was = new Map(before.map(p => [p.name, p.version]));
  const out = [];
  for (const p of current) {
    if (p.private) continue;
    if (!STABLE.test(p.version)) {
      throw new Error(
        `${p.name}: the version must be a stable X.Y.Z, not "${p.version}"`,
      );
    }
    if (p.publishConfig?.access !== 'public') {
      throw new Error(
        `${p.name}: a published package must have publishConfig.access "public"`,
      );
    }
    if (increased(was.get(p.name) ?? '0.0.0', p.version)) {
      out.push({ name: p.name, version: p.version });
    }
  }
  return out;
}

const REGISTRY = process.env.RELEASE_REGISTRY ?? 'https://registry.npmjs.org';

/**
 * The names that npm does not know at all. npm trusted publishing needs a package that already exists, so the
 * workflow cannot publish a first version. Finding that here costs a minute; finding it at the publish step comes
 * after the whole consumer test. A lookup that fails for any other reason is not counted: the publish step will say.
 */
export async function unpublished(names, fetchFn = fetch) {
  const out = [];
  for (const name of names) {
    try {
      const res = await fetchFn(`${REGISTRY}/${encodeURIComponent(name)}`);
      if (res.status === 404) out.push(name);
    } catch {
      // not known to be missing
    }
  }
  return out;
}

/**
 * The packages whose current version npm does not serve. A release that stopped half way, or a first version that
 * could not be published yet, leaves such a version behind; the next push publishes it, so no release step is run by
 * hand. A lookup that fails for any other reason is not counted.
 */
export async function unserved(packages, fetchFn = fetch) {
  const out = [];
  for (const p of packages) {
    try {
      const res = await fetchFn(
        `${REGISTRY}/${encodeURIComponent(p.name)}/${p.version}`,
      );
      if (res.status === 404) out.push(p);
    } catch {
      // not known to be missing
    }
  }
  return out;
}

const ROOT = fileURLToPath(new URL('..', import.meta.url));

function readCurrent() {
  return readdirSync(join(ROOT, 'plugins')).flatMap(d => {
    try {
      return [
        JSON.parse(
          readFileSync(join(ROOT, 'plugins', d, 'package.json'), 'utf8'),
        ),
      ];
    } catch {
      return [];
    }
  });
}

function readBefore(base) {
  const files = execFileSync(
    'git',
    ['ls-tree', '-r', '--name-only', base, 'plugins'],
    {
      cwd: ROOT,
      encoding: 'utf8',
    },
  )
    .split('\n')
    .filter(f => /^plugins\/[^/]+\/package\.json$/.test(f));
  return files.map(f =>
    JSON.parse(
      execFileSync('git', ['show', `${base}:${f}`], {
        cwd: ROOT,
        encoding: 'utf8',
      }),
    ),
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const base = process.env.RELEASE_BASE;
    if (!base || !/^[0-9a-f]{40}$/.test(base) || /^0+$/.test(base)) {
      throw new Error('RELEASE_BASE must be the full previous push commit SHA');
    }
    const current = readCurrent();
    const planned = releasePlan(readBefore(base), current);
    const publishable = current.filter(p => !p.private);
    const absent = await unpublished(publishable.map(p => p.name));
    const missing = planned.map(p => p.name).filter(n => absent.includes(n));
    if (missing.length) {
      throw new Error(
        `${missing.join(', ')} ${
          missing.length === 1 ? 'is' : 'are'
        } not on npmjs.com yet. ` +
          'npm trusted publishing cannot publish the first version of a package. Publish it once by hand and add ' +
          'a trusted publisher, as RELEASING.md says under "One-time setup", then run the release again.',
      );
    }
    // A package that was never published is not in any plan, so without this it would stay missing unnoticed.
    if (absent.length) {
      console.log(
        `::warning title=Not on npm::${absent.join(', ')} ${
          absent.length === 1 ? 'is' : 'are'
        } not on npmjs.com yet, so ${
          absent.length === 1 ? 'it' : 'they'
        } cannot be installed. Publish once by hand and add a trusted publisher (RELEASING.md, "One-time setup").`,
      );
    }
    // A version the repository has and npm does not serve is published too, even when this push did not raise it.
    const known = new Set([...planned.map(p => p.name), ...absent]);
    const behind = await unserved(publishable.filter(p => !known.has(p.name)));
    const plan = [
      ...planned,
      ...behind.map(p => ({ name: p.name, version: p.version })),
    ];
    console.log(
      plan.length
        ? `Publish ${plan.map(p => `${p.name}@${p.version}`).join(', ')}`
        : 'No version increase; nothing to publish',
    );
    if (process.env.GITHUB_OUTPUT) {
      appendFileSync(
        process.env.GITHUB_OUTPUT,
        `publish=${plan.length > 0}\npackages=${JSON.stringify(
          plan.map(p => p.name),
        )}\n`,
      );
    }
  } catch (e) {
    console.error(`release-plan: ${e.message}`);
    process.exitCode = 1;
  }
}
