import type { BackstageCredentials } from '@backstage/backend-plugin-api';

/** The slice of the catalog service this class uses. */
export interface VisibilityCatalog {
  getEntitiesByRefs(
    request: { entityRefs: string[]; fields: string[] },
    options: { credentials: BackstageCredentials },
  ): Promise<{ items: Array<unknown | undefined> }>;
}

export interface CatalogVisibilityOptions {
  /** how long a caller's answers are remembered (default one minute) */
  ttlMs?: number;
  /** how many callers are remembered at once (default 200) */
  maxCallers?: number;
  /** refs asked in one call (default 500) */
  chunk?: number;
  now?: () => number;
}

interface Remembered {
  at: number;
  decided: Map<string, boolean>;
}

/**
 * Which records and components a caller may see, according to the catalog itself (BE-VIS-1). The metrics are
 * computed once for everybody with the service's own credentials; this decides, per caller, which rows they may
 * be shown. A caller's answers are remembered briefly and per caller, never shared (BE-VIS-3).
 */
export class CatalogVisibility {
  private readonly memory = new Map<string, Remembered>();
  private readonly ttlMs: number;
  private readonly maxCallers: number;
  private readonly chunk: number;
  private readonly now: () => number;

  constructor(
    private readonly catalog: VisibilityCatalog,
    options: CatalogVisibilityOptions = {},
  ) {
    this.ttlMs = options.ttlMs ?? 60_000;
    this.maxCallers = options.maxCallers ?? 200;
    this.chunk = options.chunk ?? 500;
    this.now = options.now ?? Date.now;
  }

  /** The refs, out of `refs`, that this caller can read. A catalog failure fails the request: nothing is guessed. */
  async visible(
    credentials: BackstageCredentials,
    refs: string[],
  ): Promise<Set<string>> {
    // a service call (the search indexer, another plugin) is trusted with the same data it already reads
    if ((credentials.principal as { type: string }).type === 'service')
      return new Set(refs);
    const remembered = this.remembered(credentials);
    const unknown = [...new Set(refs)].filter(r => !remembered.decided.has(r));
    for (let i = 0; i < unknown.length; i += this.chunk) {
      const entityRefs = unknown.slice(i, i + this.chunk);
      const { items } = await this.catalog.getEntitiesByRefs(
        {
          entityRefs,
          fields: ['kind', 'metadata.name', 'metadata.namespace'],
        },
        { credentials },
      );
      entityRefs.forEach((ref, at) =>
        remembered.decided.set(ref, items[at] !== undefined),
      );
    }
    return new Set(refs.filter(r => remembered.decided.get(r)));
  }

  private remembered(credentials: BackstageCredentials): Remembered {
    const who = (credentials.principal as { userEntityRef: string })
      .userEntityRef;
    const now = this.now();
    const have = this.memory.get(who);
    if (have && now - have.at <= this.ttlMs) return have;
    const fresh: Remembered = { at: now, decided: new Map() };
    this.memory.delete(who);
    this.memory.set(who, fresh);
    if (this.memory.size > this.maxCallers)
      this.memory.delete(this.memory.keys().next().value as string);
    return fresh;
  }
}
