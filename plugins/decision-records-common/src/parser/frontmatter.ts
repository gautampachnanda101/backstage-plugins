import { parseDocument } from 'yaml';
import type { Root } from 'mdast';

export interface FrontmatterResult {
  data: Record<string, unknown>;
  bad: boolean;
  /** line (1-based) on which the body starts */
  bodyStartLine: number;
}

/** Reads the leading YAML node produced by remark-frontmatter (COM-PARSE-4). */
export function readFrontmatter(root: Root): FrontmatterResult {
  const first = root.children[0] as
    | { type: string; value: string; position: { end: { line: number } } }
    | undefined;
  if (!first || first.type !== 'yaml') {
    return { data: {}, bad: false, bodyStartLine: 1 };
  }
  const bodyStartLine = first.position.end.line + 1;
  const doc = parseDocument(first.value, { schema: 'core' });
  if (doc.errors.length || doc.warnings.length) {
    return { data: {}, bad: true, bodyStartLine };
  }
  let value: unknown;
  try {
    value = doc.toJS({ maxAliasCount: 50 });
  } catch {
    return { data: {}, bad: true, bodyStartLine };
  }
  if (value === null || value === undefined) {
    return { data: {}, bad: false, bodyStartLine };
  }
  if (typeof value !== 'object' || Array.isArray(value)) {
    return { data: {}, bad: true, bodyStartLine };
  }
  return { data: value as Record<string, unknown>, bad: false, bodyStartLine };
}

/** First defined value among the given key aliases (kebab-case and camelCase). */
export function pick(
  data: Record<string, unknown>,
  ...keys: string[]
): unknown {
  for (const k of keys) {
    if (data[k] !== undefined && data[k] !== null) return data[k];
  }
  return undefined;
}

export function asString(v: unknown): string | undefined {
  if (typeof v === 'string') return v.trim() || undefined;
  if (typeof v === 'number') return String(v);
  return undefined;
}

function itemToString(x: unknown): string {
  if (typeof x === 'string') return x.trim();
  return typeof x === 'number' ? String(x) : '';
}

export function asStringList(v: unknown): string[] {
  let raw: unknown[] = [];
  if (Array.isArray(v)) raw = v;
  else if (typeof v === 'string') raw = v.split(',');
  return raw.map(itemToString).filter(Boolean);
}
