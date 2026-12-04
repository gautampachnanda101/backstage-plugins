import type { Entity } from '@backstage/catalog-model';
import {
  DecisionRecordEntity,
  isDecisionRecordEntity,
} from '@backstage-community/plugin-decision-records-common';
import type { OrgUnit } from '@backstage-community/plugin-decision-records-node';
import {
  Metrics,
  MetricComponent,
  computeMetrics,
} from '../metrics/computeMetrics';
import type { HealthWeights } from '../metrics/computeHealth';

type Page = { items: Entity[]; pageInfo: { nextCursor?: string } };

/** The slice of the catalog service this class uses. */
export interface MetricsCatalog {
  queryEntities(
    request: {
      filter?:
        | Record<string, string | string[]>
        | Array<Record<string, string | string[]>>;
      fields?: string[];
      limit?: number;
      cursor?: string;
    },
    options: { credentials: unknown },
  ): Promise<Page>;
}

export interface MetricsServiceOptions {
  catalog: MetricsCatalog;
  credentials: () => Promise<unknown>;
  units: () => Promise<OrgUnit[]>;
  now?: () => Date;
  /** How long a computed result is reused; metrics are aggregates, so seconds-old data is fine (ADR011). */
  ttlMs?: number;
  weights?: HealthWeights;
  staleProposalDays?: number;
}

const PAGE = 500;

/** Computes metrics from catalog entities and caches the result, so request handlers never scan (ADR011). */
export class MetricsService {
  private cached?: { at: number; value: Promise<Metrics> };

  constructor(private readonly opts: MetricsServiceOptions) {}

  get(): Promise<Metrics> {
    const now = (this.opts.now ?? (() => new Date()))();
    const ttl = this.opts.ttlMs ?? 60_000;
    if (!this.cached || now.getTime() - this.cached.at >= ttl) {
      const value = this.compute(now);
      this.cached = { at: now.getTime(), value };
      value.catch(() => {
        this.cached = undefined;
      });
    }
    return this.cached.value;
  }

  private async compute(now: Date): Promise<Metrics> {
    const credentials = await this.opts.credentials();
    const [entities, comps, units] = await Promise.all([
      this.readAll({ kind: ['ADR', 'RFC'] }, credentials),
      this.readAll({ kind: 'Component' }, credentials),
      this.opts.units(),
    ]);
    const records = entities.filter((e): e is DecisionRecordEntity =>
      isDecisionRecordEntity(e),
    );
    const components: MetricComponent[] = comps.map(c => ({
      ref: `component:${c.metadata.namespace ?? 'default'}/${c.metadata.name}`,
      owner: typeof c.spec?.owner === 'string' ? c.spec.owner : undefined,
    }));
    return computeMetrics({
      records,
      units,
      components,
      now,
      weights: this.opts.weights,
      staleProposalDays: this.opts.staleProposalDays,
    });
  }

  private async readAll(
    filter: Record<string, string | string[]>,
    credentials: unknown,
  ): Promise<Entity[]> {
    const out: Entity[] = [];
    let cursor: string | undefined;
    do {
      const page: Page = await this.opts.catalog.queryEntities(
        cursor ? { cursor } : { filter, limit: PAGE },
        { credentials },
      );
      out.push(...page.items);
      cursor = page.pageInfo.nextCursor;
    } while (cursor);
    return out;
  }
}
