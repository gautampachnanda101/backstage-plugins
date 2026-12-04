import type { HostUsage } from '@gautampachnanda101/plugin-decision-records-common';

/**
 * The latest source control API usage the catalog module sent (BE-USAGE-1). It lives in memory: it is empty after a
 * restart and the next scan fills it again. It holds counts only, never a token or any content.
 */
export class ScmUsageStore {
  private latest: { hosts: HostUsage[]; updatedAt: string } | undefined;

  constructor(private readonly now: () => number = Date.now) {}

  set(hosts: HostUsage[]): void {
    this.latest = { hosts, updatedAt: new Date(this.now()).toISOString() };
  }

  get(): { hosts: HostUsage[]; updatedAt?: string } {
    return this.latest ?? { hosts: [] };
  }
}
