/**
 * Redirect stubs (CAT-SCAN-11): a file that only says "Moved to ..." is a
 * pointer, not a decision record. Detection invents a status and a template
 * for it, so the scan leaves it out (and counts it).
 *
 * A file is a stub only when BOTH hold: its body is short, and it starts
 * with one of the patterns. A short record that merely mentions a move
 * ("We moved to Postgres") is kept.
 */

/** Settings for the stub check; the vocabulary is data (ADR018). @public */
export interface StubsConfig {
  enabled: boolean;
  maxChars: number;
  patterns: RegExp[];
}

/** The `decisionRecords.scan.stubs` block as it is written in app-config. */
export interface StubsConfigInput {
  enabled?: boolean;
  maxChars?: number;
  patterns?: string[];
}

const KEY = 'decisionRecords.scan.stubs';

export const DEFAULT_STUBS: StubsConfig = {
  enabled: true,
  maxChars: 400,
  patterns: [
    // "Moved to [..](..)", "This RFC has been moved to ...", "has moved to"
    /^(this\s+[\w\s-]{0,30}?\b(has|have)\s+(been\s+)?)?moved\s+to\b/i,
    // "This draft design has [become a proposal](...)"
    /^this\s+[\w\s-]{0,30}?\bhas\s+\[?become\s+a\s+proposal\b/i,
  ],
};

// A group that repeats inside a repeated group is the classic shape of
// catastrophic backtracking, so it is refused rather than run.
const NESTED_REPEAT = /\((?:[^()\\]|\\.)*[+*](?:[^()\\]|\\.)*\)[+*{]/;

function compile(source: string): RegExp {
  if (NESTED_REPEAT.test(source)) {
    throw new Error(
      `${KEY}.patterns: "${source}" repeats a repeated group, which can take exponential time`,
    );
  }
  try {
    return new RegExp(source, 'i');
  } catch (e) {
    throw new Error(`${KEY}.patterns: "${source}" is not valid: ${e}`);
  }
}

export function stubsFromConfig(input?: StubsConfigInput): StubsConfig {
  if (input?.maxChars !== undefined && !(input.maxChars > 0)) {
    throw new Error(`${KEY}.maxChars must be greater than 0`);
  }
  return {
    enabled: input?.enabled ?? DEFAULT_STUBS.enabled,
    maxChars: input?.maxChars ?? DEFAULT_STUBS.maxChars,
    patterns: input?.patterns
      ? input.patterns.map(compile)
      : DEFAULT_STUBS.patterns,
  };
}

function bodyOf(text: string): string {
  const plain = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const noFront = plain.replace(/^---\r?\n[\s\S]*?\r?\n---[ \t]*(\r?\n|$)/, '');
  return noFront
    .trim()
    .replace(/^#{1,6}[ \t][^\n]*(\n|$)/, '')
    .trim();
}

export function isRedirectStub(text: string, cfg: StubsConfig): boolean {
  if (!cfg.enabled) return false;
  const body = bodyOf(text);
  if (body === '' || body.length > cfg.maxChars) return false;
  return cfg.patterns.some(p => p.test(body));
}
