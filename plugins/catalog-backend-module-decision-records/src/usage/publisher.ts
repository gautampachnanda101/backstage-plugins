import type { HostUsage } from '@gautampachnanda101/plugin-decision-records-common';

const MIN_INTERVAL_MS = 10_000;

/** Anything that may report API usage; a provider without `usage()` is skipped. */
export type UsageSource = { usage?: () => HostUsage[] };

/**
 * Sends the providers' API usage to the decision-records backend (CAT-USAGE-1), at most once every 10 seconds, and
 * only when some provider has been called. It never throws: a backend that is down must not fail a scan.
 * @public
 */
export function createUsagePublisher(o: {
  sources: UsageSource[];
  post: (body: string) => Promise<{ ok: boolean; status: number }>;
  logger: { debug(message: string): void };
  now?: () => number;
}): () => Promise<void> {
  const now = o.now ?? Date.now;
  let last = -Infinity;
  return async () => {
    if (now() - last < MIN_INTERVAL_MS) return;
    const usage = o.sources.flatMap(s => s.usage?.() ?? []);
    if (!usage.length) return;
    last = now();
    try {
      const res = await o.post(JSON.stringify(usage));
      if (!res.ok)
        o.logger.debug(`Could not send API usage: HTTP ${res.status}`);
    } catch (e) {
      o.logger.debug(`Could not send API usage: ${(e as Error).message}`);
    }
  };
}
