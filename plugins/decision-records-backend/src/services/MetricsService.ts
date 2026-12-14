import type { AttentionComponent } from '../metrics/attention';
import type { Entity } from '@backstage/catalog-model';
import type { TextOverrides } from '../metrics/texts';
import {
  DecisionRecordEntity,
  RepositoryInsightsEntity,
  isDecisionRecordEntity,
  isRepositoryInsightsEntity,
} from '@gpachnanda/plugin-decision-records-common';
import type { OrgUnit } from '@gpachnanda/plugin-decision-records-node';
import {
  Metrics,
  MetricComponent,
  computeMetrics,
} from '../metrics/computeMetrics';
import type { HealthWeights } from '../metrics/computeHealth';
import type { EngagementContext } from '../metrics/engagement';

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
  healthTexts?: TextOverrides;
}

const PAGE = 500;

/** What one computation produced: the metrics, and the records and people they came from. */
interface Computed {
  metrics: Metrics;
  records: DecisionRecordEntity[];
  users: Map<string, string>;
  components: AttentionComponent[];
}

/** Computes metrics from catalog entities and caches the result, so request handlers never scan (ADR011). */
export class MetricsService {
  private cached?: { at: number; value: Promise<Computed> };
  private cachedRepos?: {
    at: number;
    value: Promise<RepositoryInsightsEntity[]>;
  };

  constructor(private readonly opts: MetricsServiceOptions) {}

  get(): Promise<Metrics> {
    return this.computed().then(c => c.metrics);
  }

  /** The records and the display names of the catalog users, for the engagement views (MET-ENG-5). */
  async input(): Promise<{
    records: DecisionRecordEntity[];
    users: EngagementContext['users'];
    components: AttentionComponent[];
  }> {
    const { records, users, components } = await this.computed();
    return { records, users, components };
  }

  /** The `repository-insights` entities the catalog module wrote, cached like the metrics (MET-REP-10, ADR011). */
  repositories(): Promise<RepositoryInsightsEntity[]> {
    const now = (this.opts.now ?? (() => new Date()))();
    const ttl = this.opts.ttlMs ?? 60_000;
    if (!this.cachedRepos || now.getTime() - this.cachedRepos.at >= ttl) {
      const value = this.opts
        .credentials()
        .then(credentials =>
          this.readAll(
            { kind: 'Resource', 'spec.type': 'repository-insights' },
            credentials,
          ),
        )
        .then(all => all.filter(isRepositoryInsightsEntity));
      this.cachedRepos = { at: now.getTime(), value };
      // an empty answer is not kept: the catalog module writes the facts a little after start (ADR011: the read is bounded)
      value.then(
        all => {
          if (!all.length) this.cachedRepos = undefined;
        },
        () => {
          this.cachedRepos = undefined;
        },
      );
    }
    return this.cachedRepos.value;
  }

  private computed(): Promise<Computed> {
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

  private async compute(now: Date): Promise<Computed> {
    const credentials = await this.opts.credentials();
    const [entities, comps, people, units] = await Promise.all([
      this.readAll({ kind: ['ADR', 'RFC'] }, credentials),
      this.readAll({ kind: 'Component' }, credentials),
      this.readAll({ kind: 'User' }, credentials),
      this.opts.units(),
    ]);
    const records = entities.filter((e): e is DecisionRecordEntity =>
      isDecisionRecordEntity(e),
    );
    const components: MetricComponent[] = comps.map(c => ({
      ref: `component:${c.metadata.namespace ?? 'default'}/${c.metadata.name}`,
      owner: typeof c.spec?.owner === 'string' ? c.spec.owner : undefined,
    }));
    const users = new Map(
      people.map(u => [
        `user:${u.metadata.namespace ?? 'default'}/${
          u.metadata.name
        }`.toLowerCase(),
        displayName(u),
      ]),
    );
    const metrics = computeMetrics({
      records,
      units,
      components,
      now,
      weights: this.opts.weights,
      staleProposalDays: this.opts.staleProposalDays,
      healthTexts: this.opts.healthTexts,
    });
    const attentionComponents: AttentionComponent[] = comps.map((c, i) => ({
      ref: components[i].ref,
      title: c.metadata.title ?? c.metadata.name,
      ...(typeof c.spec?.type === 'string' ? { type: c.spec.type } : {}),
      ...(components[i].owner ? { owner: components[i].owner } : {}),
    }));
    return { metrics, records, users, components: attentionComponents };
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

function displayName(user: Entity): string {
  const profile = user.spec?.profile as { displayName?: string } | undefined;
  return profile?.displayName ?? user.metadata.title ?? user.metadata.name;
}
