import { parseEntityRef } from '@backstage/catalog-model';
import type { Link } from 'mdast';
import { nodeText } from './ast';
import { dirname, resolveRelative } from './posix';

const SHORTHAND = /^(ADR|RFC)[-\s]?\d+$/i;
const SCHEME = /^([a-z][a-z0-9+.-]*:|\/\/)/i;

/** Normalises one link value from frontmatter (COM-PARSE-18). Returns undefined when invalid. */
export function normaliseRef(
  raw: unknown,
  recordPath: string,
): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const s = raw.trim();
  if (SHORTHAND.test(s)) return s;
  const noFragment = s.split('#')[0];
  if (noFragment.toLowerCase().endsWith('.md') && !SCHEME.test(noFragment)) {
    const resolved = resolveRelative(dirname(recordPath), noFragment);
    return resolved ? `path:${resolved}` : undefined;
  }
  try {
    parseEntityRef(s);
    return s;
  } catch {
    return undefined;
  }
}

/** Resolves a markdown link target to a repo path ref, or undefined when it is not a local .md file. */
export function linkToPath(
  url: string,
  recordPath: string,
): string | undefined {
  const target = url.split('#')[0].split('?')[0];
  if (!target.toLowerCase().endsWith('.md') || SCHEME.test(target))
    return undefined;
  const resolved = resolveRelative(dirname(recordPath), target);
  return resolved ? `path:${resolved}` : undefined;
}

/** True when the link (text, or the text before it on its line) says "supersede(s)". */
export function mentionsSupersede(link: Link, content: string): boolean {
  if (/supersede/i.test(nodeText(link))) return true;
  const start = link.position!.start.offset!; // parsed links always carry a position
  const lineStart = content.lastIndexOf('\n', start - 1) + 1;
  return /supersede/i.test(content.slice(lineStart, start));
}

export function pushUnique(list: string[], v: string): void {
  if (!list.includes(v)) list.push(v);
}
