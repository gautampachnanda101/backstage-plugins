import type { BackstageCredentials } from '@backstage/backend-plugin-api';
import type { Entity } from '@backstage/catalog-model';
import type { Config } from '@backstage/config';
import { InputError, NotAllowedError, NotFoundError } from '@backstage/errors';
import {
  ANNOTATION_CONTENT_HASH,
  ANNOTATION_PUBLISH_CONFLUENCE,
  ANNOTATION_REPO,
  ANNOTATION_REPO_VISIBILITY,
  LifecycleRegistry,
} from '@gpachnanda/plugin-decision-records-common';
import {
  DecisionRecordPublisher,
  OrgUnit,
  PublishResult,
  PublishableRecord,
  RepoRef,
  publishContentHash,
} from '@gpachnanda/plugin-decision-records-node';
import pLimit from 'p-limit';
import type { PublishStateStore } from './PublishStateStore';

/** The backend's side of one publisher's settings; the publisher module reads and checks the rest. */
export interface PublisherConfig {
  enabled: boolean;
  mode: 'auto' | 'manual';
  allowedSpaces: string[];
  defaultSpace?: string;
  concurrency: number;
}

export function publisherConfig(config: Config, id: string): PublisherConfig {
  const c = config.getOptionalConfig(`decisionRecords.publishers.${id}`);
  return {
    enabled: c?.getOptionalBoolean('enabled') ?? false,
    mode: c?.getOptionalString('mode') === 'auto' ? 'auto' : 'manual',
    allowedSpaces: c?.getOptionalStringArray('allowedSpaces') ?? [],
    defaultSpace: c?.getOptionalString('defaultSpace'),
    concurrency: c?.getOptionalNumber('concurrency') ?? 2,
  };
}

export interface PublishCatalog {
  getEntityByRef(
    ref: string,
    options: { credentials: BackstageCredentials },
  ): Promise<Entity | undefined>;
  getEntities(
    request: {
      filter: { kind: string[] };
      offset: number;
      limit: number;
    },
    options: { credentials: BackstageCredentials },
  ): Promise<{ items: Entity[] }>;
}

export interface PublishServiceOptions {
  publisher: (id: string) => DecisionRecordPublisher | undefined;
  publisherIds: () => string[];
  config: (id: string) => PublisherConfig;
  catalog: PublishCatalog;
  body: (
    credentials: BackstageCredentials,
    kind: string,
    namespace: string,
    name: string,
  ) => Promise<{ markdown: string; viewUrl?: string }>;
  /** the images of the diagrams in a record that lives at `location` (CONF-PUB-8) */
  diagrams: (
    markdown: string,
    location: string,
  ) => Promise<PublishableRecord['diagrams']>;
  units: () => Promise<OrgUnit[]>;
  lifecycles: LifecycleRegistry;
  scmOf: (host: string) => RepoRef['scm'];
  store: PublishStateStore;
  /** whether this caller has `record.publish` on each of these records, in the same order */
  permitted: (
    credentials: BackstageCredentials,
    entityRefs: string[],
  ) => Promise<boolean[]>;
  audit: (
    entityRef: string,
    target: string,
    result: PublishResult,
  ) => Promise<void>;
  sleep: (ms: number) => Promise<void>;
}

export interface PublishRequest {
  space?: string;
  orgs?: Array<{ org: string; space?: string }>;
}

export type RecordResult = PublishResult & { entityRef: string };

/** What the repository's config says, as the catalog module recorded it on the entity. */
interface RepoPublish {
  enabled?: boolean;
  mode?: 'auto' | 'manual';
  space?: string;
  parentPageId?: string;
}

const ATTEMPTS = 3;
const PAGE = 500;

const refOf = (e: Entity) =>
  `${e.kind.toLowerCase()}:${e.metadata.namespace ?? 'default'}/${
    e.metadata.name
  }`;

/** The unit a record belongs to and its ancestors, nearest first. */
function chain(entity: Entity, units: OrgUnit[]): OrgUnit[] {
  const out: OrgUnit[] = [];
  const seen = new Set<string>();
  let id = (entity.spec?.org as string | undefined)?.split('/').pop();
  while (id && !seen.has(id)) {
    seen.add(id);
    const wanted = id;
    const unit = units.find(u => u.id === wanted);
    if (!unit) break;
    out.push(unit);
    id = unit.parentId;
  }
  return out;
}

function repoPublish(entity: Entity): RepoPublish {
  const text = entity.metadata.annotations?.[ANNOTATION_PUBLISH_CONFLUENCE];
  return text ? (JSON.parse(text) as RepoPublish) : {};
}

/** Sends decision records to a publisher and remembers what was sent (SPEC-04 §4.7). */
export class PublishService {
  private readonly limits = new Map<string, ReturnType<typeof pLimit>>();

  constructor(private readonly o: PublishServiceOptions) {}

  async states(credentials: BackstageCredentials, entityRef: string) {
    await this.readable(credentials, entityRef);
    return this.o.store.list(entityRef);
  }

  /** The publishers and, for each org unit, where its records would go. No credential is in it (BE-PUB-6). */
  async targets() {
    const units = await this.o.units();
    const publishers = this.o.publisherIds().map(id => {
      const { enabled, mode, allowedSpaces, defaultSpace } = this.o.config(id);
      return { id, enabled, mode, allowedSpaces, defaultSpace };
    });
    const orgs = units.map(u => ({
      id: u.id,
      name: u.name,
      parentId: u.parentId,
      publishers: Object.fromEntries(
        publishers.map(p => [
          p.id,
          {
            space: u.settings?.confluence?.space ?? p.defaultSpace,
            mode: u.settings?.confluence?.mode ?? p.mode,
          },
        ]),
      ),
    }));
    return { publishers, orgs };
  }

  async publishRecord(
    credentials: BackstageCredentials,
    target: string,
    entityRef: string,
    request: PublishRequest = {},
  ): Promise<RecordResult> {
    this.publisherFor(target, request);
    const [may] = await this.o.permitted(credentials, [entityRef]);
    if (!may)
      throw new NotAllowedError(`Missing record.publish on ${entityRef}`);
    const entity = await this.readable(credentials, entityRef);
    return this.send(
      credentials,
      target,
      entity,
      await this.o.units(),
      request.space,
    );
  }

  /** Publishes the records of the chosen org units and their descendants, or every record when none is chosen. */
  async publishMany(
    credentials: BackstageCredentials,
    target: string,
    request: PublishRequest,
  ): Promise<{ results: RecordResult[] }> {
    this.publisherFor(target, request);
    const units = await this.o.units();
    for (const { org } of request.orgs ?? []) {
      if (!units.some(u => u.id === org))
        throw new InputError(`Unknown org unit "${org}"`);
    }
    const chosen: Array<{ entity: Entity; space?: string }> = [];
    for (const entity of await this.records(credentials)) {
      let space = request.space;
      if (request.orgs) {
        const match = chain(entity, units)
          .map(u => request.orgs?.find(o => o.org === u.id))
          .find(Boolean);
        if (!match) continue;
        space = match.space ?? request.space;
      }
      chosen.push({ entity, space });
    }
    const may = await this.o.permitted(
      credentials,
      chosen.map(c => refOf(c.entity)),
    );
    const results = chosen.map(({ entity, space }, at) =>
      may[at]
        ? this.send(credentials, target, entity, units, space)
        : Promise.resolve<RecordResult>({
            entityRef: refOf(entity),
            status: 'refused',
            reason: 'not-permitted',
          }),
    );
    return { results: await Promise.all(results) };
  }

  /** Publishes what changed since it was last sent, for the records whose mode is `auto` (BE-PUB-3). */
  async autoPublish(
    credentials: BackstageCredentials,
    target: string,
  ): Promise<{ results: RecordResult[] }> {
    const { enabled, mode } = this.o.config(target);
    if (!enabled || !this.o.publisher(target)) return { results: [] };
    const units = await this.o.units();
    const work: Array<Promise<RecordResult>> = [];
    for (const entity of await this.records(credentials)) {
      const wanted =
        repoPublish(entity).mode ??
        chain(entity, units)[0]?.settings?.confluence?.mode ??
        mode;
      if (wanted !== 'auto') continue;
      const state = await this.o.store.get(refOf(entity), target);
      const hash = entity.metadata.annotations?.[ANNOTATION_CONTENT_HASH];
      if (state?.sourceHash === hash && state !== undefined) continue;
      work.push(this.send(credentials, target, entity, units));
    }
    return { results: await Promise.all(work) };
  }

  /** The kill switch and the space allowlist, before anything is read or sent (BE-PUB-1, BE-PUB-5). */
  private publisherFor(
    target: string,
    request: PublishRequest,
  ): DecisionRecordPublisher {
    const publisher = this.o.publisher(target);
    const config = this.o.config(target);
    if (!publisher || !config.enabled)
      throw new NotFoundError(`Publishing to "${target}" is not turned on`);
    const asked = [request.space, ...(request.orgs ?? []).map(o => o.space)];
    for (const space of asked) {
      if (space !== undefined && !config.allowedSpaces.includes(space))
        throw new InputError(`Space "${space}" is not on the allowlist`);
    }
    return publisher;
  }

  private async readable(
    credentials: BackstageCredentials,
    entityRef: string,
  ): Promise<Entity> {
    const entity = await this.o.catalog.getEntityByRef(entityRef, {
      credentials,
    });
    if (!entity) throw new NotFoundError(`${entityRef} not found`);
    return entity;
  }

  private async records(credentials: BackstageCredentials): Promise<Entity[]> {
    const all: Entity[] = [];
    for (let offset = 0; ; offset += PAGE) {
      const { items } = await this.o.catalog.getEntities(
        { filter: { kind: ['ADR', 'RFC'] }, offset, limit: PAGE },
        { credentials },
      );
      all.push(...items);
      if (items.length < PAGE) return all;
    }
  }

  /** One record through the publisher, at most `concurrency` at a time (BE-PUB-7), then state and audit. */
  private send(
    credentials: BackstageCredentials,
    target: string,
    entity: Entity,
    units: OrgUnit[],
    requested?: string,
  ): Promise<RecordResult> {
    let limit = this.limits.get(target);
    if (!limit) {
      limit = pLimit(this.o.config(target).concurrency);
      this.limits.set(target, limit);
    }
    return limit(async () => {
      const entityRef = refOf(entity);
      const result = await this.attempt(
        credentials,
        target,
        entity,
        units,
        requested,
      );
      await this.o.audit(entityRef, target, result);
      return { entityRef, ...result };
    });
  }

  private async attempt(
    credentials: BackstageCredentials,
    target: string,
    entity: Entity,
    units: OrgUnit[],
    requested?: string,
  ): Promise<PublishResult> {
    const publisher = this.o.publisher(target) as DecisionRecordPublisher;
    const config = this.o.config(target);
    const entityRef = refOf(entity);
    const repo = repoPublish(entity);
    const lineage = chain(entity, units);
    const unit = lineage[0]?.settings?.confluence;
    const home = repo.space ?? unit?.space ?? config.defaultSpace;
    const space = requested ?? home;
    const previous = await this.o.store.get(entityRef, target);
    // a page lives in one space: publishing into another makes a new page there and leaves the old one
    const sameSpace = previous?.space === space;
    const sent =
      previous?.externalId && previous.version && sameSpace
        ? {
            externalId: previous.externalId,
            contentHash: previous.contentHash as string,
            version: previous.version,
          }
        : undefined;
    let record: PublishableRecord;
    try {
      record = await this.record(credentials, entity, lineage);
    } catch (e) {
      return { status: 'failed', reason: (e as Error).message };
    }
    const settings = {
      enabled: repo.enabled ?? unit?.enabled ?? true,
      mode: repo.mode ?? unit?.mode ?? config.mode,
      target: {
        space,
        parentPageId: space === home ? repo.parentPageId : undefined,
        allowPrivate: unit?.allowPrivate === true,
      },
    };
    const result = await this.retried(() =>
      publisher.publish(record, settings, sent),
    );
    const done =
      result.status === 'published' || result.status === 'skipped-unchanged';
    await this.o.store.save({
      ...(previous ?? { entityRef, target }),
      entityRef,
      target,
      ...(done
        ? {
            space,
            externalId: result.externalId,
            externalUrl: result.externalUrl ?? previous?.externalUrl,
            version: result.version,
            contentHash: record.contentHash,
            sourceHash: entity.metadata.annotations?.[ANNOTATION_CONTENT_HASH],
          }
        : {}),
      lastStatus: result.status,
    });
    return result;
  }

  /** Tries a failed publish again, waiting 1 then 2 seconds; after the third failure it warns (BE-PUB-4). */
  private async retried(
    publish: () => Promise<PublishResult>,
  ): Promise<PublishResult> {
    for (let attempt = 1; ; attempt++) {
      let result: PublishResult;
      try {
        result = await publish();
      } catch (e) {
        result = { status: 'failed', reason: (e as Error).message };
      }
      if (result.status !== 'failed') return result;
      if (attempt === ATTEMPTS) {
        return {
          ...result,
          warnings: [...(result.warnings ?? []), 'PUBLISH_FAILED'],
        };
      }
      await this.o.sleep(1000 * 2 ** (attempt - 1));
    }
  }

  private async record(
    credentials: BackstageCredentials,
    entity: Entity,
    lineage: OrgUnit[],
  ): Promise<PublishableRecord> {
    const annotations = entity.metadata.annotations ?? {};
    const spec = entity.spec as Record<string, any>;
    const kind = entity.kind as 'ADR' | 'RFC';
    const { markdown, viewUrl } = await this.o.body(
      credentials,
      kind,
      entity.metadata.namespace ?? 'default',
      entity.metadata.name,
    );
    const [host, ...path] = String(annotations[ANNOTATION_REPO]).split('/');
    const name = path.pop() ?? '';
    const status = this.o.lifecycles
      .get(spec.lifecycle)
      ?.statuses.find(s => s.id === spec.status);
    const location = annotations['decisions.backstage.io/source-location'];
    const record = {
      entityRef: refOf(entity),
      kind,
      title: entity.metadata.title ?? entity.metadata.name,
      number: spec.number as number | undefined,
      status: {
        id: spec.status as string,
        label: status?.label ?? (spec.status as string),
        category: spec.statusCategory,
      },
      orgPath: lineage.map(u => u.name).reverse(),
      repo: { scm: this.o.scmOf(host), host, owner: path.join('/'), name },
      sourceUrl: viewUrl ?? '',
      gitSha: annotations[ANNOTATION_CONTENT_HASH] ?? '',
      markdown,
      diagrams: location ? await this.o.diagrams(markdown, location) : [],
      tags: entity.metadata.tags ?? [],
      owner: spec.owner as string | undefined,
      deciders: (spec.deciders as string[] | undefined) ?? [],
      date: spec.date as string | undefined,
      visibility: (annotations[ANNOTATION_REPO_VISIBILITY] ??
        'private') as PublishableRecord['visibility'],
    };
    return { ...record, contentHash: publishContentHash(record) };
  }
}
