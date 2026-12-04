import type {
  OrgDirectory,
  OrgRule,
  OrgUnit,
} from '@gautampachnanda101/plugin-decision-records-node';

/** Repo-mapping rules declared in app-config (`decisionRecords.orgRules`). The units come from the org-units plugin. @public */
export class ConfigOrgDirectory implements OrgDirectory {
  constructor(
    private readonly cfg: {
      orgRules: Array<{
        unit: string;
        kind: OrgRule['kind'];
        value: string;
        priority?: number;
      }>;
    },
  ) {}

  async listOrgUnits(): Promise<OrgUnit[]> {
    return [];
  }

  async listOrgRules(): Promise<OrgRule[]> {
    return this.cfg.orgRules.map((r, i) => ({
      id: `config-${i}`,
      unitId: r.unit,
      kind: r.kind,
      value: r.value,
      priority: r.priority ?? 100,
    }));
  }
}

/**
 * Reads units and/or rules from a backend plugin with a service token (ADR020): units from the org-units plugin,
 * rules from the decision-records backend. A kind without a path is empty. @public
 */
export class HttpOrgDirectory implements OrgDirectory {
  constructor(
    private readonly opts: {
      baseUrl: () => Promise<string>;
      paths: { units?: string; rules?: string };
      token: () => Promise<string>;
      fetch: (
        url: string,
        init: {
          headers: Record<string, string>;
          method?: string;
          body?: string;
        },
      ) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;
    },
  ) {}

  private async get<T>(path: string): Promise<T[]> {
    const res = await this.opts.fetch(`${await this.opts.baseUrl()}${path}`, {
      headers: { Authorization: `Bearer ${await this.opts.token()}` },
    });
    if (!res.ok) throw new Error(`GET ${path} failed with HTTP ${res.status}`);
    const body = (await res.json()) as { items?: T[] };
    if (!Array.isArray(body.items))
      throw new Error(`GET ${path} returned a malformed body`);
    return body.items;
  }

  async listOrgUnits(): Promise<OrgUnit[]> {
    return this.opts.paths.units
      ? this.get<OrgUnit>(this.opts.paths.units)
      : [];
  }

  async listOrgRules(): Promise<OrgRule[]> {
    return this.opts.paths.rules
      ? this.get<OrgRule>(this.opts.paths.rules)
      : [];
  }
}

/** Combines several directories; later sources win by id and a failing source is skipped. @public */
export class MergedOrgDirectory implements OrgDirectory {
  constructor(
    private readonly sources: OrgDirectory[],
    private readonly logger: { warn(message: string): void },
  ) {}

  private async collect<T>(
    read: (d: OrgDirectory) => Promise<T[]>,
  ): Promise<T[]> {
    const out: T[] = [];
    for (const source of this.sources) {
      try {
        out.push(...(await read(source)));
      } catch (e) {
        this.logger.warn(
          `Org directory source failed: ${(e as Error).message}`,
        );
      }
    }
    return out;
  }

  async listOrgUnits(): Promise<OrgUnit[]> {
    const byId = new Map<string, OrgUnit>();
    for (const u of await this.collect(d => d.listOrgUnits()))
      byId.set(u.id, u);
    return [...byId.values()];
  }

  listOrgRules(): Promise<OrgRule[]> {
    return this.collect(d => d.listOrgRules());
  }
}
