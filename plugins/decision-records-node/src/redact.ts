const MIN_SECRET_LENGTH = 6;

/** Replaces every occurrence of every secret (shorter ones are ignored) with `***`. @public */
export function redact(input: string, secrets: string[]): string {
  let out = input;
  for (const s of secrets) {
    if (s.length >= MIN_SECRET_LENGTH) {
      out = out.split(s).join('***');
    }
  }
  return out;
}

/** Returns an Error whose message and whole cause chain are redacted; the stack is dropped. @public */
export function redactError(e: unknown, secrets: string[]): Error {
  const message = redact(e instanceof Error ? e.message : String(e), secrets);
  const cause =
    e instanceof Error && e.cause !== undefined
      ? redactError(e.cause, secrets)
      : undefined;
  const out = cause ? new Error(message, { cause }) : new Error(message);
  out.stack = `${out.name}: ${out.message}`;
  return out;
}

const MAX_CAUSE = 200;

/**
 * Why something failed, as a log may show it: the first line only (parsers quote the file below it), without
 * credentials or query strings, and at most 200 characters.
 * @public
 */
export function failureCause(e: unknown): string {
  return (e instanceof Error ? e.message : String(e))
    .split('\n', 1)[0]
    .replace(/, ".*" is not valid JSON/, ' is not valid JSON')
    .replace(/(https?:\/\/)[^/\s@]+@/g, '$1')
    .replace(/(https?:\/\/[^\s?#]+)[?#]\S*/g, '$1')
    .replace(/\b(Bearer|Basic) [\w.~+/=-]+/g, '$1 ***')
    .slice(0, MAX_CAUSE);
}
