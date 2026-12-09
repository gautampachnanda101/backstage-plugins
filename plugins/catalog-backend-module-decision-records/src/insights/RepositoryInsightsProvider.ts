import pLimit from 'p-limit';
import type {
  DeferredEntity,
  EntityProvider,
  EntityProviderConnection,
} from '@backstage/plugin-catalog-node';
import {
  REPOSITORY_INSIGHTS_TYPE,
  RepositoryInsights,
  RepositoryInsightsEntity,
} from '@gpachnanda/plugin-decision-records-common';
import {
  RepoRef,
  ScmProvider,
  repoKey,
} from '@gpachnanda/plugin-decision-records-node';
import { computeInsights } from './computeInsights';
import type { QualityReader } from './qualityReader';

/** A Component with a source location, as the catalog module reads it (MET-REP-1). @public */
export interface ComponentRef {
  name: string;
  namespace: string;
  /** the entity ref of `spec.owner`; undefined when the Component names none */
  owner?: string;
  repo: RepoRef;
  /** the SonarQube project key from the Component's annotation, when it has one */
  projectKey?: string;
}

/** The knobs of `techInsights.repositoryInsights` (MET-REP-8). @public */
export interface InsightsSettings {
  windowDays: number;
  staleBranchDays: number;
  hotspotCount: number;
  maxRepositories: number;
  /** a repository whose fingerprint did not change is read again after this many hours, so time-based facts stay true */
  refreshHours: number;
  concurrency: number;
}

/** Options of {@link RepositoryInsightsProvider}. @public */
export interface RepositoryInsightsProviderOptions {
  taskRunner: {
    run(task: { id: string; fn: () => Promise<void> }): Promise<void>;
  };
  logger: { warn(message: string): void; info(message: string): void };
  settings: InsightsSettings;
  /** every Component that has a source location, read from the catalog in pages of at most 200 (MET-REP-1) */
  listComponents(): Promise<ComponentRef[]>;
  providerFor(host: string): ScmProvider | undefined;
  /** the optional reader of coverage and the quality gate; absent unless configured (MET-REP-9) */
  quality?: QualityReader;
  now?: () => Date;
}

const LOCATION_KEY = 'decision-records:repository-insights';
const HOUR = 3_600_000;

type Cached = { fingerprint: string; at: number; insights: RepositoryInsights };

/**
 * Writes one `repository-insights` Resource per Component, with the facts of its repository (MET-REP-1, MET-REP-11).
 * An unchanged repository is not read again (MET-REP-2); one that fails keeps its previous facts and never stops the rest.
 * @public
 */
export class RepositoryInsightsProvider implements EntityProvider {
  private connection?: EntityProviderConnection;
  private readonly cache = new Map<string, Cached>();

  constructor(private readonly o: RepositoryInsightsProviderOptions) {}

  getProviderName(): string {
    return 'RepositoryInsightsProvider';
  }

  async connect(connection: EntityProviderConnection): Promise<void> {
    this.connection = connection;
    await this.o.taskRunner.run({
      id: 'decision-records-repository-insights',
      fn: () => this.refresh(),
    });
  }

  async refresh(): Promise<void> {
    if (!this.connection) return;
    const { logger, settings } = this.o;
    const now = (this.o.now ?? (() => new Date()))();
    let components: ComponentRef[];
    try {
      components = (await this.o.listComponents()).slice(
        0,
        settings.maxRepositories,
      );
    } catch (e) {
      logger.warn(
        `Repository insights could not list the Components, keeping the last facts: ${
          (e as Error).message
        }`,
      );
      return;
    }
    const limit = pLimit(settings.concurrency);
    const entities = await Promise.all(
      components.map(c =>
        limit(async (): Promise<DeferredEntity | undefined> => {
          const insights = await this.insightsOf(c, now);
          return insights
            ? { entity: toEntity(c, insights), locationKey: LOCATION_KEY }
            : undefined;
        }),
      ),
    );
    const live = new Set(components.map(c => repoKey(c.repo)));
    for (const key of [...this.cache.keys()])
      if (!live.has(key)) this.cache.delete(key);
    const written = entities.filter(
      (e): e is DeferredEntity => e !== undefined,
    );
    await this.connection.applyMutation({ type: 'full', entities: written });
    logger.info(
      `Repository insights: wrote ${written.length} of ${components.length} repositories`,
    );
  }

  /** Adds coverage and the gate when the optional reader is configured; a reader that fails leaves them out (MET-REP-9). */
  private async withQuality(
    c: ComponentRef,
    insights: RepositoryInsights,
  ): Promise<RepositoryInsights> {
    if (!this.o.quality) return insights;
    try {
      const quality = await this.o.quality(c);
      return Object.keys(quality).length ? { ...insights, quality } : insights;
    } catch (e) {
      this.o.logger.warn(
        `Quality of ${repoKey(c.repo)} could not be read: ${
          (e as Error).message
        }`,
      );
      return insights;
    }
  }

  private async insightsOf(
    c: ComponentRef,
    now: Date,
  ): Promise<RepositoryInsights | undefined> {
    const key = repoKey(c.repo);
    const scm = this.o.providerFor(c.repo.host);
    if (!scm?.getInsightsFingerprint || !scm.getRepositorySnapshot)
      return undefined;
    const cached = this.cache.get(key);
    try {
      const fingerprint = await scm.getInsightsFingerprint(c.repo);
      if (
        cached &&
        cached.fingerprint === fingerprint &&
        now.getTime() - cached.at < this.o.settings.refreshHours * HOUR
      ) {
        return cached.insights;
      }
      const { windowDays, staleBranchDays, hotspotCount } = this.o.settings;
      const snap = await scm.getRepositorySnapshot(c.repo, { windowDays });
      const insights = await this.withQuality(
        c,
        computeInsights(
          { ...snap, now, hasCatalogOwner: c.owner !== undefined },
          { windowDays, staleBranchDays, hotspotCount },
        ),
      );
      this.cache.set(key, { fingerprint, at: now.getTime(), insights });
      return insights;
    } catch (e) {
      this.o.logger.warn(
        `Repository insights of ${key} failed, keeping its previous facts: ${
          (e as Error).message
        }`,
      );
      return cached?.insights;
    }
  }
}

function toEntity(
  c: ComponentRef,
  insights: RepositoryInsights,
): RepositoryInsightsEntity {
  const location = `decision-records:repository-insights/${c.name}`;
  return {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Resource',
    metadata: {
      name: c.name,
      namespace: c.namespace,
      title: `Repository insights: ${c.name}`,
      annotations: {
        'decisions.backstage.io/component': `component:${c.namespace}/${c.name}`,
        'backstage.io/managed-by-location': location,
        'backstage.io/managed-by-origin-location': location,
      },
    },
    spec: {
      type: REPOSITORY_INSIGHTS_TYPE,
      owner: c.owner ?? 'unknown',
      insights,
    },
  };
}
