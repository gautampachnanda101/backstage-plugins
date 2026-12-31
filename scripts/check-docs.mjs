#!/usr/bin/env node
/*
 * Documentation check (TST-DOC-2, TST-DOC-3, CNV-REL-3). Fails when a document names a package that does not
 * exist, still uses the old scope for one of our packages, links to another copy of this repository, has a
 * broken link or anchor, or when the user guide and the config.d.ts files disagree about configuration keys.
 * Usage: node scripts/check-docs.mjs
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const OWN_SCOPE = '@gpachnanda/';
/** Packages of the same author that live in other repositories and that these plugins name as optional. */
const OUTSIDE = new Set(['@gpachnanda/topologue']);
const OWN_REPO = 'gautampachnanda101/backstage-plugins';
const CONFIG_ROOTS = [
  'decisionRecords',
  'orgUnits',
  'techInsights',
  'cbom',
  'topologue',
];
const CONFIGURE = 'docs/user-guide/configure.md';

/** GitHub's heading anchor: lower-case, punctuation removed, spaces to hyphens. */
export function slugify(heading) {
  return heading
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-');
}

const stripCode = text =>
  text.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');

function anchorsOf(content) {
  const seen = new Map();
  const out = new Set();
  for (const m of content
    .replace(/```[\s\S]*?```/g, '')
    .matchAll(/^#{1,6}\s+(.+?)\s*#*\s*$/gm)) {
    const slug = slugify(m[1]);
    const n = seen.get(slug) ?? 0;
    seen.set(slug, n + 1);
    out.add(n === 0 ? slug : `${slug}-${n}`);
  }
  return out;
}

/** Keys declared by the `Config` interface of a config.d.ts, as dotted paths Arrays, unions and interfaces
 * declared in the same file are looked through. */
export function declaredConfigKeys(source) {
  const sf = ts.createSourceFile(
    'config.d.ts',
    source,
    ts.ScriptTarget.Latest,
    true,
  );
  const keys = new Set();
  const nameOf = m => m.name.getText().replace(/^['"]|['"]$/g, '');
  const interfaces = new Map();
  sf.forEachChild(n => {
    if (ts.isInterfaceDeclaration(n)) interfaces.set(n.name.text, n);
  });
  // `seen` stops an interface that refers to itself
  const walk = (node, path, seen = new Set()) => {
    if (ts.isTypeReferenceNode(node)) {
      const name = node.typeName.getText();
      const target = interfaces.get(name);
      if (target && !seen.has(name))
        members(target, path, new Set([...seen, name]));
    } else if (ts.isTypeLiteralNode(node)) {
      members(node, path, seen);
    } else if (ts.isArrayTypeNode(node)) walk(node.elementType, path, seen);
    else if (ts.isParenthesizedTypeNode(node)) walk(node.type, path, seen);
    else if (ts.isUnionTypeNode(node) || ts.isIntersectionTypeNode(node)) {
      node.types.forEach(t => walk(t, path, seen));
    }
  };
  function members(node, path, seen) {
    for (const m of node.members) {
      if (ts.isPropertySignature(m) && m.type) {
        const p = [...path, nameOf(m)];
        keys.add(p.join('.'));
        walk(m.type, p, seen);
      }
    }
  }
  const config = interfaces.get('Config');
  if (config) members(config, [], new Set(['Config']));
  return keys;
}

const userFacing = p =>
  p === 'README.md' ||
  p.startsWith('docs/user-guide/') ||
  /^plugins\/[^/]+\/README\.md$/.test(p);

/** Pure check over `files` (path → content). Returns a list of problems; empty means the documents are right. */
export function checkDocs({ files, packages, declaredKeys, exists }) {
  const problems = [];
  const known = new Set(packages);
  const suffixes = packages
    .filter(p => p.startsWith(OWN_SCOPE))
    .map(p => p.slice(OWN_SCOPE.length));
  const anchors = new Map(
    [...files]
      .filter(([p]) => p.endsWith('.md'))
      .map(([p, c]) => [p, anchorsOf(c)]),
  );

  for (const [path, content] of files) {
    if (userFacing(path)) {
      for (const m of content.matchAll(/@gpachnanda\/[a-z0-9-]+/g)) {
        if (!known.has(m[0]) && !OUTSIDE.has(m[0]))
          problems.push(
            `${path}: names ${m[0]}, which is not a package of this repository`,
          );
      }
    }
    for (const s of suffixes) {
      if (new RegExp(`@backstage-community/${s}(?![\\w-])`).test(content)) {
        problems.push(
          `${path}: uses the old scope for ${s} (it is ${OWN_SCOPE}${s})`,
        );
      }
    }
    for (const m of content.matchAll(
      /github\.com\/([\w.-]+\/backstage-plugins)(?![\w-])/g,
    )) {
      if (m[1] !== OWN_REPO)
        problems.push(`${path}: links to ${m[1]}, not to ${OWN_REPO}`);
    }
    if (!path.endsWith('.md')) continue;
    for (const m of stripCode(content).matchAll(
      /\[[^\]\n]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g,
    )) {
      const link = m[1];
      if (/^(https?:|mailto:)/.test(link)) continue;
      const [target, anchor] = link.split('#');
      const resolved = target
        ? posix
            .normalize(posix.join(posix.dirname(path), target))
            .replace(/\/$/, '')
        : path;
      if (!files.has(resolved) && !exists(resolved)) {
        problems.push(
          `${path}: the link ${link} points to ${resolved}, which does not exist`,
        );
      } else if (
        anchor &&
        resolved.endsWith('.md') &&
        anchors.has(resolved) &&
        !anchors.get(resolved).has(anchor)
      ) {
        problems.push(
          `${path}: the link ${link} points to an anchor that does not exist in ${resolved}`,
        );
      }
    }
  }

  if (declaredKeys.size > 0) {
    const guide = files.get(CONFIGURE);
    if (guide === undefined) {
      problems.push(
        `${CONFIGURE}: missing, but packages declare configuration keys`,
      );
    } else {
      const documented = new Set();
      for (const m of guide.matchAll(/`([A-Za-z][\w-]*(?:\.[\w-]+)*)`/g)) {
        if (CONFIG_ROOTS.includes(m[1].split('.')[0])) documented.add(m[1]);
      }
      for (const k of declaredKeys) {
        if (!documented.has(k))
          problems.push(
            `${CONFIGURE}: the key ${k} is declared in a config.d.ts but not documented`,
          );
      }
      for (const k of documented) {
        if (!declaredKeys.has(k))
          problems.push(
            `${CONFIGURE}: documents ${k}, which is not declared in any config.d.ts`,
          );
      }
    }
  }
  return problems;
}

function walkMarkdown(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walkMarkdown(p, out);
    else if (name.endsWith('.md')) out.push(p);
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const paths = [
    ...readdirSync('.').filter(f => f.endsWith('.md')),
    ...walkMarkdown('docs'),
    ...readdirSync('plugins')
      .map(f => join('plugins', f, 'README.md'))
      .filter(existsSync),
  ];
  const files = new Map(paths.map(p => [p, readFileSync(p, 'utf8')]));
  const packages = [];
  const declaredKeys = new Set();
  for (const folder of readdirSync('plugins')) {
    const pj = join('plugins', folder, 'package.json');
    if (existsSync(pj))
      packages.push(JSON.parse(readFileSync(pj, 'utf8')).name);
    const cfg = join('plugins', folder, 'config.d.ts');
    if (existsSync(cfg))
      declaredConfigKeys(readFileSync(cfg, 'utf8')).forEach(k =>
        declaredKeys.add(k),
      );
  }
  const problems = checkDocs({
    files,
    packages,
    declaredKeys,
    exists: p => existsSync(p),
  });
  if (problems.length) {
    console.error(problems.join('\n'));
    console.error(`\n${problems.length} documentation problem(s)`);
    process.exit(1);
  }
  console.log(`✓ ${files.size} documents checked`);
}
