import { failureCause } from '@gpachnanda/plugin-decision-records-node';
import pLimit from 'p-limit';
import type {
  DeferredEntity,
  EntityProvider,
  EntityProviderConnection,
} from '@backstage/plugin-catalog-node';
import type {
  DecisionRecordEntity,
  RecordWarning,
  RepoConfig,
} from '@gpachnanda/plugin-decision-records-common';
import {
  RepoRef,
  repoKey,
  repoSlug,
} from '@gpachnanda/plugin-decision-records-node';
import type { ScanOutcome, ScannedRecord } from '../scan/scanRepo';

/** A repository found by discovery, with the config the app-config gave it, if any. @public */
export interface DiscoveredRepo {
  repo: RepoRef;
  inlineConfig?: RepoConfig;
}

/** Options of {@link DecisionRecordEntityProvider}. @public */
export interface DecisionRecordEntityProviderOptions {
  taskRunner: {
    run(task: { id: string; fn: () => Promise<void> }): Promise<void>;
  };
  logger: { warn(message: string): void; info?(message: string): void };
  /** `complete: false` means a listing failed, so a missing repository is not known to be gone */
  discover(): Promise<{ repos: DiscoveredRepo[]; complete: boolean }>;
  scan(
    repo: DiscoveredRepo,
    slug: string,
    opts: { previousHeadSha?: string; force: boolean },
  ): Promise<ScanOutcome>;
  concurrency?: number;
  /** called once per refresh before scanning, e.g. to reload the org tree */
  beforeRefresh?(): Promise<void>;
}

const LOCATION_PREFIX = 'decision-records:repo:';
const sourceUrl = (e: DecisionRecordEntity) =>
  (
    e.metadata.annotations?.['decisions.backstage.io/source-location'] ?? ''
  ).replace(/^url:/, '');
const hashOf = (e: DecisionRecordEntity) =>
  e.metadata.annotations?.['decisions.backstage.io/content-hash'];

interface Item {
  repoKey: string;
  rec: ScannedRecord;
}

/** Keeps one entity per shared frontmatter `id`; the canonical copy lists the others in `spec.mirrors` (ADR013). */
function applyMirrors(items: Item[]): Item[] {
  const groups = new Map<string, Item[]>();
  const out: Item[] = [];
  for (const item of items) {
    const id = item.rec.frontmatterId;
    if (id === undefined) out.push(item);
    else groups.set(id, [...(groups.get(id) ?? []), item]);
  }
  for (const group of groups.values()) {
    if (group.length === 1) {
      out.push(group[0]);
      continue;
    }
    const sorted = [...group].sort((a, b) =>
      a.repoKey.localeCompare(b.repoKey),
    );
    const declared = new Set(sorted.map(i => i.rec.canonical).filter(Boolean));
    const claimed = sorted.filter(i => declared.has(sourceUrl(i.rec.entity)));
    const winner =
      claimed[0] ??
      sorted.find(i => i.rec.entity.spec.location === 'service') ??
      sorted[0];
    const others = sorted.filter(i => i !== winner);
    const warnings: RecordWarning[] = [
      ...(winner.rec.entity.spec.warnings ?? []),
    ];
    if (
      !claimed.length &&
      new Set(sorted.map(i => hashOf(i.rec.entity))).size > 1
    ) {
      warnings.push({
        code: 'MIRROR_CONFLICT',
        message: 'copies of this record differ and none is declared canonical',
      });
    }
    const entity: DecisionRecordEntity = {
      ...winner.rec.entity,
      spec: {
        ...winner.rec.entity.spec,
        mirrors: others.map(o => sourceUrl(o.rec.entity)),
        ...(warnings.length ? { warnings } : {}),
      },
    };
    out.push({ ...winner, rec: { ...winner.rec, entity } });
  }
  return out;
}

const entityRef = (e: DecisionRecordEntity) =>
  `${e.kind.toLowerCase()}:${e.metadata.namespace ?? 'default'}/${
    e.metadata.name
  }`;

/**
 * Scans every discovered repository on a schedule, skips unchanged ones, de-duplicates mirrors and
 * applies the difference to the catalog (full first, then deltas). One failing repo never affects the others.
 * @public
 */
export class DecisionRecordEntityProvider implements EntityProvider {
  private connection?: EntityProviderConnection;
  private readonly heads = new Map<string, string>();
  private readonly byRepo = new Map<string, ScannedRecord[]>();
  private emitted?: Map<string, { deferred: DeferredEntity; json: string }>;

  constructor(private readonly options: DecisionRecordEntityProviderOptions) {}

  getProviderName(): string {
    return 'DecisionRecordEntityProvider';
  }

  async connect(connection: EntityProviderConnection): Promise<void> {
    this.connection = connection;
    await this.options.taskRunner.run({
      id: 'decision-records-full-scan',
      fn: () => this.refresh(),
    });
  }

  async refresh(opts: { force?: boolean } = {}): Promise<void> {
    if (!this.connection) return;
    const { logger } = this.options;
    try {
      await this.options.beforeRefresh?.();
    } catch (e) {
      logger.warn(`Refresh preparation failed: ${failureCause(e)}`);
    }
    let repos: DiscoveredRepo[];
    let complete: boolean;
    try {
      ({ repos, complete } = await this.options.discover());
    } catch (e) {
      logger.warn(`Repository discovery failed: ${failureCause(e)}`);
      return;
    }
    const nameCount = new Map<string, number>();
    for (const d of repos)
      nameCount.set(d.repo.name, (nameCount.get(d.repo.name) ?? 0) + 1);
    const duplicated = (d: DiscoveredRepo) =>
      (nameCount.get(d.repo.name) as number) > 1;
    const limit = pLimit(this.options.concurrency ?? 8);
    await Promise.all(
      repos.map(d =>
        limit(async () => {
          const key = repoKey(d.repo);
          try {
            const outcome = await this.options.scan(
              d,
              repoSlug(d.repo, () => duplicated(d)),
              {
                previousHeadSha: this.heads.get(key),
                force: opts.force ?? false,
              },
            );
            this.heads.set(key, outcome.headSha);
            if (!outcome.skipped) this.byRepo.set(key, outcome.records);
          } catch (e) {
            logger.warn(
              `Scan of ${key} failed, keeping its previous entities: ${
                (e as Error).message
              }`,
            );
          }
        }),
      ),
    );
    const current = new Set(repos.map(d => repoKey(d.repo)));
    for (const key of [...this.byRepo.keys()]) {
      // a repository missing from an incomplete listing is not known to be gone
      if (complete && !current.has(key)) {
        this.byRepo.delete(key);
        this.heads.delete(key);
      }
    }

    const items = applyMirrors(
      [...this.byRepo.entries()].flatMap(([key, recs]) =>
        recs.map(rec => ({ repoKey: key, rec })),
      ),
    );
    const desired = new Map<
      string,
      { deferred: DeferredEntity; json: string }
    >();
    for (const { repoKey: key, rec } of items) {
      desired.set(entityRef(rec.entity), {
        deferred: {
          entity: rec.entity,
          locationKey: `${LOCATION_PREFIX}${key}`,
        },
        json: JSON.stringify(rec.entity),
      });
    }
    await this.apply(desired);
  }

  private async apply(
    desired: Map<string, { deferred: DeferredEntity; json: string }>,
  ): Promise<void> {
    const connection = this.connection!; // refresh() returns early when not connected
    if (!this.emitted) {
      await connection.applyMutation({
        type: 'full',
        entities: [...desired.values()].map(v => v.deferred),
      });
    } else {
      const added = [...desired.entries()]
        .filter(([ref, v]) => this.emitted!.get(ref)?.json !== v.json)
        .map(([, v]) => v.deferred);
      const removed = [...this.emitted.entries()]
        .filter(([ref]) => !desired.has(ref))
        .map(([, v]) => v.deferred);
      if (added.length || removed.length) {
        await connection.applyMutation({ type: 'delta', added, removed });
      }
    }
    this.emitted = desired;
  }
}
