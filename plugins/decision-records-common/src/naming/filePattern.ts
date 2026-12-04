/** The file name used when a template does not set one. @public */
export const DEFAULT_FILE_PATTERN = '{number:4}-{slug}.md';

/** The parts a file name can carry. @public */
export interface FileNameParts {
  number?: number;
  slug?: string;
  date?: string;
}

const TOKEN = /\{([a-z]+)(?::(\d+))?\}/g;

/** Returns what is wrong with a pattern, or undefined when it is usable. @public */
export function validateFilePattern(pattern: string): string | undefined {
  if (!pattern.endsWith('.md')) return 'a file name pattern must end in .md';
  if (pattern.includes('/') || pattern.includes('\\'))
    return 'a file name pattern cannot contain a folder; set the directory separately';
  const seen = new Set<string>();
  for (const m of pattern.matchAll(TOKEN)) {
    const [token, name, width] = m;
    if (!['number', 'slug', 'date'].includes(name))
      return `unknown placeholder ${token}; use {number}, {number:3}, {slug} or {date}`;
    if (seen.has(name)) return `${token} can be used once`;
    seen.add(name);
    if (
      width !== undefined &&
      (name !== 'number' || Number(width) < 1 || Number(width) > 6)
    )
      return `${token} is not valid; the number width is 1 to 6, as in {number:3}`;
  }
  if (!seen.has('number') && !seen.has('date'))
    return 'a file name pattern needs a number or a date, so records can be told apart';
  if (/\}\{/.test(pattern))
    return 'put a separator such as - between placeholders';
  return undefined;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Builds a file name from a pattern. @public */
export function formatFileName(pattern: string, parts: FileNameParts): string {
  return pattern.replace(TOKEN, (_all, name: string, width?: string) => {
    if (name === 'number')
      return parts.number === undefined
        ? ''
        : String(parts.number).padStart(Number(width ?? 1), '0');
    return String(name === 'slug' ? parts.slug : parts.date);
  });
}

/** Reads the parts out of a file name, or returns undefined when the name does not follow the pattern. @public */
export function matchFileName(
  pattern: string,
  fileName: string,
): FileNameParts | undefined {
  const names: string[] = [];
  let source = '';
  let last = 0;
  for (const m of pattern.matchAll(TOKEN)) {
    source += escape(pattern.slice(last, m.index));
    last = m.index! + m[0].length;
    const [, name, width] = m;
    names.push(name);
    if (name === 'number') source += width ? `(\\d{${width},})` : '(\\d+)';
    else if (name === 'date') source += '(\\d{4}-\\d{2}-\\d{2})';
    else source += '([A-Za-z0-9][A-Za-z0-9._-]*?)';
  }
  source += escape(pattern.slice(last));
  const hit = new RegExp(`^${source}$`).exec(fileName);
  if (!hit) return undefined;
  const parts: FileNameParts = {};
  names.forEach((name, i) => {
    if (name === 'number') parts.number = parseInt(hit[i + 1], 10);
    else if (name === 'date') parts.date = hit[i + 1];
    else parts.slug = hit[i + 1];
  });
  return parts;
}
