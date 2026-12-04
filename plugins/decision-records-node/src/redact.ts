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
