import { LIMITS } from '@gautampachnanda101/plugin-decision-records-node';
import pLimit from 'p-limit';

/** Thrown, without calling the host, while a host's circuit is open (SCM-ALL-5). @public */
export class CircuitOpenError extends Error {
  constructor(host?: string) {
    super(
      `${
        host ?? 'The host'
      } is not answering, so calls to it are paused for a minute`,
    );
    this.name = 'CircuitOpenError';
  }
}

/** Options for {@link HostGate}. `now` and `sleep` exist so that tests need no real time. @public */
export interface HostGateOptions {
  concurrency?: number;
  maxRetries?: number;
  maxWaitMs?: number;
  failureThreshold?: number;
  openMs?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

type HttpLikeError = {
  status?: number;
  response?: { headers?: Record<string, string | undefined> };
};

const BASE_BACKOFF_MS = 1000;

/**
 * One gate per remote host (SCM-ALL-3 … SCM-ALL-5): at most `concurrency` calls at once, rate-limited
 * and 5xx calls retried at most `maxRetries` times, and a circuit that opens after `failureThreshold`
 * failed calls in a row and stays open for `openMs`.
 * @public
 */
export class HostGate {
  private readonly limit: ReturnType<typeof pLimit>;
  private readonly maxRetries: number;
  private readonly maxWaitMs: number;
  private readonly failureThreshold: number;
  private readonly openMs: number;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;
  private failures = 0;
  private openUntil = 0;
  private retried = 0;
  private limited = 0;

  constructor(opts: HostGateOptions = {}) {
    this.limit = pLimit(opts.concurrency ?? LIMITS.perHostConcurrency);
    this.maxRetries = opts.maxRetries ?? 3;
    this.maxWaitMs = opts.maxWaitMs ?? 60_000;
    this.failureThreshold = opts.failureThreshold ?? 5;
    this.openMs = opts.openMs ?? 60_000;
    this.now = opts.now ?? Date.now;
    this.sleep = opts.sleep ?? (ms => new Promise(r => setTimeout(r, ms)));
  }

  run<T>(fn: () => Promise<T>): Promise<T> {
    return this.limit(async () => {
      if (this.now() < this.openUntil) throw new CircuitOpenError();
      for (let attempt = 0; ; attempt++) {
        try {
          const out = await fn();
          this.failures = 0;
          return out;
        } catch (e) {
          if (isRateLimited(e as HttpLikeError)) this.limited++;
          const wait = this.waitFor(e, attempt);
          if (wait === undefined) {
            if (isServerFailure(e)) this.recordFailure();
            throw e;
          }
          this.retried++;
          await this.sleep(wait);
        }
      }
    });
  }

  /** What this host has made the gate do since the process started (SCM-ALL-14). */
  stats(): { retries: number; rateLimited: number; circuitOpen: boolean } {
    return {
      retries: this.retried,
      rateLimited: this.limited,
      circuitOpen: this.now() < this.openUntil,
    };
  }

  private recordFailure(): void {
    this.failures++;
    if (this.failures >= this.failureThreshold) {
      this.openUntil = this.now() + this.openMs;
      this.failures = this.failureThreshold - 1;
    }
  }

  /** Milliseconds to wait before retrying, or undefined when the error must be thrown now. */
  private waitFor(e: unknown, attempt: number): number | undefined {
    if (attempt >= this.maxRetries) return undefined;
    const err = e as HttpLikeError;
    const headers = err.response?.headers ?? {};
    const backoff = BASE_BACKOFF_MS * 2 ** attempt;
    if (isRateLimited(err)) {
      const wait = this.hinted(headers) ?? backoff;
      return wait > this.maxWaitMs ? undefined : wait;
    }
    return isServerFailure(e) ? backoff : undefined;
  }

  private hinted(
    headers: Record<string, string | undefined>,
  ): number | undefined {
    const after = Number(headers['retry-after']);
    if (headers['retry-after'] !== undefined && Number.isFinite(after)) {
      return Math.max(0, after * 1000);
    }
    const reset = Number(headers['x-ratelimit-reset']);
    if (headers['x-ratelimit-reset'] !== undefined && Number.isFinite(reset)) {
      return Math.max(0, reset * 1000 - this.now());
    }
    return undefined;
  }
}

function isServerFailure(e: unknown): boolean {
  const status = (e as HttpLikeError).status;
  return status === undefined || status >= 500;
}

/** A 429, or a 403 that carries a rate-limit header: the host is asking us to slow down. */
function isRateLimited(err: HttpLikeError): boolean {
  const headers = err.response?.headers ?? {};
  return (
    err.status === 429 ||
    (err.status === 403 &&
      (headers['retry-after'] !== undefined ||
        headers['x-ratelimit-remaining'] === '0'))
  );
}
