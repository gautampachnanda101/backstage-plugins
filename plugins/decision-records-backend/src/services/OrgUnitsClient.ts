import type { OrgUnit } from '@backstage-community/plugin-decision-records-node';

/** The slice of Backstage's AuthService and DiscoveryService this class uses. */
export interface OrgUnitsClientOptions {
  baseUrl: () => Promise<string>;
  token: () => Promise<string>;
  fetch: (
    url: string,
    init: { headers: Record<string, string> },
  ) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;
  logger: { warn(message: string): void };
  now?: () => number;
  /** Milliseconds a read is reused. The tree changes rarely and metrics are aggregates (ADR011). */
  ttlMs?: number;
}

/**
 * Reads the organisation tree from the org-units plugin over HTTP with a service token (ADR020, ADR024).
 * The decisions plugin works without it: when the org-units plugin is absent or down, the tree is empty and
 * every record counts for the whole company.
 */
export class OrgUnitsClient {
  private cached?: { at: number; units: OrgUnit[] };

  constructor(private readonly opts: OrgUnitsClientOptions) {}

  async list(): Promise<OrgUnit[]> {
    const now = (this.opts.now ?? Date.now)();
    if (this.cached && now - this.cached.at < (this.opts.ttlMs ?? 15_000))
      return this.cached.units;
    try {
      const res = await this.opts.fetch(
        `${await this.opts.baseUrl()}/internal/units`,
        { headers: { Authorization: `Bearer ${await this.opts.token()}` } },
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = (await res.json()) as { items?: OrgUnit[] };
      if (!Array.isArray(body.items)) throw new Error('malformed body');
      this.cached = { at: now, units: body.items };
    } catch (e) {
      this.opts.logger.warn(
        `Could not read org units; showing the whole company only: ${
          (e as Error).message
        }`,
      );
      this.cached = { at: now, units: [] };
    }
    return this.cached.units;
  }

  async exists(id: string): Promise<boolean> {
    return (await this.list()).some(u => u.id === id);
  }
}
