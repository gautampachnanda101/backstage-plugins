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
  failureCause,
  publishContentHash,
} from '@gpachnanda/plugin-decision-records-node';
import pLimit from 'p-limit';
import type { PublishStateStore } from './PublishStateStore';

/** The backend's side of one publisher's settings; the publisher module reads and checks the rest. */
export interface PublisherConfig {
  /** the kind of publisher; instances of one kind share out the org units */
  type: string;
  /** the org units this instance alone publishes; empty takes those no instance lists */
  units: string[];
  enabled: boolean;
  mode: 'auto' | 'manual';
  allowedSpaces: string[];
  defaultSpace?: string;
  concurrency: number;
  /** where an org unit's records go, by unit id (BE-PUB-8) */
  orgs: Record<string, Destination>;
  /** where readers reach Backstage, for the link on each published page (BE-PUB-9) */
  backstageUrl: string;
  /** whether records of private repositories are sent, and who may then read them (BE-PUB-11) */
  privateRepos: {
    publish: boolean;
    access: 'groups' | 'space';
    groups: string[];
  };
}

function withoutTrailingSlashes(value: string): string {
  let end = value.length;
  while (value[end - 1] === '/') end--;
  return value.slice(0, end);
}

export interface Destination {
  space?: string;
  parentPageId?: string;
  readGroups?: string[];
}

function destinations(c: Config | undefined): Record<string, Destination> {
  const orgs = c?.getOptionalConfig('orgs');
  return Object.fromEntries(
    (orgs?.keys() ?? []).map(id => {
      const org = (orgs as Config).getConfig(id);
      return [
        id,
        {
          space: org.getOptionalString('space'),
          parentPageId: org.getOptionalString('parentPageId'),
          readGroups: org.getOptionalStringArray('readGroups'),
        },
      ];
    }),
  );
}

/** Every publisher app-config names, whether or not it is switched on or installed. */
export const configuredPublishers = (config: Config): string[] =>
  config.getOptionalConfig('decisionRecords.publishers')?.keys() ?? [];

export function publisherConfig(config: Config, id: string): PublisherConfig {
  const c = config.getOptionalConfig(`decisionRecords.publishers.${id}`);
  return {
    enabled: c?.getOptionalBoolean('enabled') ?? false,
    mode: c?.getOptionalString('mode') === 'auto' ? 'auto' : 'manual',
    allowedSpaces: c?.getOptionalStringArray('allowedSpaces') ?? [],
    defaultSpace: c?.getOptionalString('defaultSpace'),
    concurrency: c?.getOptionalNumber('concurrency') ?? 2,
    orgs: destinations(c),
    backstageUrl: withoutTrailingSlashes(
      c?.getOptionalString('backstageUrl') ??
        config.getOptionalString('app.baseUrl') ??
        '',
    ),
    type: c?.getOptionalString('type') ?? id,
    units: c?.getOptionalStringArray('units') ?? [],
    privateRepos: {
      publish: c?.getOptionalBoolean('privateRepos.publish') ?? false,
      access:
        c?.getOptionalString('privateRepos.access') === 'space'
          ? 'space'
          : 'groups',
      groups: c?.getOptionalStringArray('privateRepos.groups') ?? [],
    },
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
  /** every publisher app-config names, switched on or not: the units they claim hold either way (BE-PUB-18) */
  configured: () => string[];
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
  logger: { warn(message: string): void };
}

export interface PublishRequest {
  space?: string;
  /** the id of the page to publish under */
  parent?: string;
  orgs?: Array<{ org: string; space?: string; parent?: string }>;
  /** entity refs, to publish these records only (BE-PUB-20) */
  records?: string[];
}

/** What one request asked for one record; `under` is the org unit the parent page stands for. */
interface Asked {
  space?: string;
  parent?: string;
  under?: string;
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
function lineageOf(from: string | undefined, units: OrgUnit[]): OrgUnit[] {
  const out: OrgUnit[] = [];
  const seen = new Set<string>();
  let id = from;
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

const chain = (entity: Entity, units: OrgUnit[]) =>
  lineageOf((entity.spec?.org as string | undefined)?.split('/').pop(), units);

/** What app-config, else the unit's own settings, say about one unit. */
function declared(unit: OrgUnit, config: PublisherConfig): Destination {
  const own = unit.settings?.confluence;
  const set = config.orgs[unit.id];
  return {
    space: set?.space ?? own?.space,
    parentPageId: set?.parentPageId ?? own?.parentPageId,
  };
}

/** The space of the first of these units, nearest first, that names one. */
const spaceOf = (lineage: OrgUnit[], config: PublisherConfig) =>
  lineage.map(u => declared(u, config).space).find(Boolean) ??
  config.defaultSpace;

/** The nearest parent page declared for this space, and the unit it stands for (BE-PUB-8). */
function parentOf(
  lineage: OrgUnit[],
  config: PublisherConfig,
  space: string | undefined,
) {
  for (const [at, unit] of lineage.entries()) {
    const { parentPageId } = declared(unit, config);
    if (parentPageId && spaceOf(lineage.slice(at), config) === space)
      return { parentPageId, under: unit.id };
  }
  return undefined;
}

/**
 * What the publisher is told about a private repository. The owner's switch decides; a unit, or one above it, can
 * only turn publishing off for itself. The groups are those of the nearest unit that names some (BE-PUB-11).
 */
function privateTarget(lineage: OrgUnit[], config: PublisherConfig) {
  const optedOut = lineage.some(
    u => u.settings?.confluence?.allowPrivate === false,
  );
  if (!config.privateRepos.publish || optedOut) return { allowPrivate: false };
  return {
    allowPrivate: true,
    access: config.privateRepos.access,
    readGroups:
      lineage.map(u => config.orgs[u.id]?.readGroups).find(Boolean) ??
      config.privateRepos.groups,
  };
}

/** A parent page named by the request, else by the repository. */
function named(
  asked: Asked,
  repoParent: string | undefined,
): { parentPageId: string; under?: string } | undefined {
  if (asked.parent) return { parentPageId: asked.parent, under: asked.under };
  return repoParent ? { parentPageId: repoParent } : undefined;
}

function repoPublish(entity: Entity): RepoPublish {
  const text = entity.metadata.annotations?.[ANNOTATION_PUBLISH_CONFLUENCE];
  return text ? (JSON.parse(text) as RepoPublish) : {};
}

/** Sends decision records to a publisher and remembers what was sent (SPEC-04 §4.7). */
export class PublishService {
  private readonly limits = new Map<string, ReturnType<typeof pLimit>>();
  private readonly unknownUnits = new Set<string>();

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
    const destination = (unit: OrgUnit, id: string) => {
      const config = this.o.config(id);
      const lineage = lineageOf(unit.id, units);
      const space = spaceOf(lineage, config);
      return {
        space,
        parentPageId: parentOf(lineage, config, space)?.parentPageId,
      };
    };
    const orgs = units.map(u => ({
      id: u.id,
      name: u.name,
      parentId: u.parentId,
      publishers: Object.fromEntries(
        publishers
          .filter(p =>
            this.serves(
              p.id,
              lineageOf(u.id, units).map(l => l.id),
            ),
          )
          .map(p => [
            p.id,
            {
              ...destination(u, p.id),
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
    const units = await this.o.units();
    if (!this.servesRecord(target, entity, units))
      return { entityRef, status: 'refused', reason: 'other-instance' };
    return this.send(credentials, target, entity, units, {
      space: request.space,
      parent: request.parent,
    });
  }

  /** Publishes the named records; else those of the chosen org units and their descendants, else every record. */
  async publishMany(
    credentials: BackstageCredentials,
    target: string,
    request: PublishRequest,
  ): Promise<{ results: RecordResult[] }> {
    this.publisherFor(target, request);
    const units = await this.o.units();
    if (request.records)
      return this.publishNamed(
        credentials,
        target,
        units,
        request.records,
        request,
      );
    for (const { org } of request.orgs ?? []) {
      if (!units.some(u => u.id === org))
        throw new InputError(`Unknown org unit "${org}"`);
    }
    const chosen: Array<{ entity: Entity; asked: Asked }> = [];
    for (const entity of await this.records(credentials)) {
      if (!this.servesRecord(target, entity, units)) continue;
      let asked: Asked = { space: request.space, parent: request.parent };
      if (request.orgs) {
        const match = chain(entity, units)
          .map(u => request.orgs?.find(o => o.org === u.id))
          .find(Boolean);
        if (!match) continue;
        asked = {
          space: match.space ?? request.space,
          parent: match.parent ?? request.parent,
          under: match.parent ? match.org : undefined,
        };
      }
      chosen.push({ entity, asked });
    }
    const may = await this.o.permitted(
      credentials,
      chosen.map(c => refOf(c.entity)),
    );
    const results = chosen.map(({ entity, asked }, at) =>
      may[at]
        ? this.send(credentials, target, entity, units, asked)
        : Promise.resolve<RecordResult>({
            entityRef: refOf(entity),
            status: 'refused',
            reason: 'not-permitted',
          }),
    );
    return { results: await Promise.all(results) };
  }

  /** One answer for each record named, whether or not it can be sent (BE-PUB-20). */
  private async publishNamed(
    credentials: BackstageCredentials,
    target: string,
    units: OrgUnit[],
    records: string[],
    { space, parent }: PublishRequest,
  ): Promise<{ results: RecordResult[] }> {
    const refs = [...new Set(records)];
    const may = await this.o.permitted(credentials, refs);
    const refused = (entityRef: string, reason: string): RecordResult => ({
      entityRef,
      status: 'refused',
      reason,
    });
    const results = refs.map(async (ref, at) => {
      if (!may[at]) return refused(ref, 'not-permitted');
      const entity = await this.o.catalog.getEntityByRef(ref, { credentials });
      if (!entity) return refused(ref, 'not-found');
      if (!this.servesRecord(target, entity, units))
        return refused(ref, 'other-instance');
      return this.send(credentials, target, entity, units, { space, parent });
    });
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
    this.warnUnknownUnits(target, units);
    const work: Array<Promise<RecordResult>> = [];
    for (const entity of await this.records(credentials)) {
      if (!this.servesRecord(target, entity, units)) continue;
      let own: RepoPublish = {};
      let unreadable = false;
      try {
        own = repoPublish(entity);
      } catch {
        unreadable = true; // sending it reports why, for this record alone
      }
      const wanted =
        own.mode ?? chain(entity, units)[0]?.settings?.confluence?.mode ?? mode;
      if (wanted !== 'auto' && !unreadable) continue;
      const state = await this.o.store.get(refOf(entity), target);
      const hash = entity.metadata.annotations?.[ANNOTATION_CONTENT_HASH];
      if (state?.sourceHash === hash && state !== undefined) continue;
      work.push(this.send(credentials, target, entity, units));
    }
    return { results: await Promise.all(work) };
  }

  /**
   * Puts the banner on the pages of records that are now superseded (BE-PUB-21). It touches published pages only, in
   * both modes. A later publish writes the page again and drops the banner, so the state then no longer says
   * `retired` and the next run puts it back.
   */
  async retireSuperseded(
    credentials: BackstageCredentials,
    target: string,
  ): Promise<void> {
    const publisher = this.o.publisher(target);
    if (!publisher?.retire || !this.o.config(target).enabled) return;
    const units = await this.o.units();
    for (const entity of await this.records(credentials, {
      'spec.statusCategory': 'superseded',
    })) {
      // the catalog filter is not trusted alone: a banner on a live decision would mislead
      if (entity.spec?.statusCategory !== 'superseded') continue;
      if (!this.servesRecord(target, entity, units)) continue;
      await this.retireOne(publisher, refOf(entity), entity, units);
    }
  }

  private async retireOne(
    publisher: DecisionRecordPublisher,
    entityRef: string,
    entity: Entity,
    units: OrgUnit[],
  ): Promise<void> {
    const state = await this.o.store.get(entityRef, publisher.id);
    if (!state?.externalId || !state.version) return;
    if (state.lastStatus === 'retired') return;
    let result: PublishResult;
    try {
      const unit = chain(entity, units)[0]?.settings?.confluence;
      if (!(repoPublish(entity).enabled ?? unit?.enabled ?? true)) return;
      result = await publisher.retire!(state.externalId, 'superseded');
    } catch (error) {
      result = { status: 'failed', reason: failureCause(error) };
    }
    const wrote = result.status === 'published';
    const done = wrote || result.status === 'skipped-unchanged';
    // a failure is tried again on the next run, and said once
    if (!done && state.lastStatus === 'retire-failed') return;
    // the page is ahead by more than the banner when someone edited it, so the next publish still sees that
    const ours = wrote && result.version === state.version + 1;
    await this.o.store.save({
      ...state,
      version: ours ? result.version : state.version,
      lastStatus: done ? 'retired' : 'retire-failed',
    });
    if (!done)
      this.o.logger.warn(
        `Marking ${entityRef} as superseded in ${
          publisher.id
        } failed: ${failureCause(result.reason)}`,
      );
    if (result.status !== 'skipped-unchanged')
      await this.o.audit(entityRef, publisher.id, result);
  }

  /**
   * Whether this publisher takes a record of these units, nearest first. The nearest unit that a publisher of the same
   * type lists belongs to the publishers that list it; a record no listed unit covers belongs to those with no list
   * (BE-PUB-17, BE-PUB-18).
   */
  private serves(target: string, unitIds: string[]): boolean {
    const mine = this.o.config(target);
    const claims = this.o
      .configured()
      .map(id => ({ id, ...this.o.config(id) }))
      .filter(c => c.type === mine.type);
    for (const unit of unitIds) {
      const owners = claims.filter(c => c.units.includes(unit));
      if (owners.length) return owners.some(c => c.id === target);
    }
    return mine.units.length === 0;
  }

  /** The record's own unit counts even when the org tree does not know it, so its claim still holds. */
  private servesRecord(target: string, entity: Entity, units: OrgUnit[]) {
    const own = (entity.spec?.org as string | undefined)?.split('/').pop();
    return this.serves(target, [
      ...(own ? [own] : []),
      ...chain(entity, units).map(u => u.id),
    ]);
  }

  private warnUnknownUnits(target: string, units: OrgUnit[]) {
    for (const id of this.o.config(target).units) {
      const key = `${target}/${id}`;
      if (units.some(u => u.id === id) || this.unknownUnits.has(key)) continue;
      this.unknownUnits.add(key);
      this.o.logger.warn(
        `decisionRecords.publishers.${target}.units names "${id}", which is not an org unit`,
      );
    }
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

  private async records(
    credentials: BackstageCredentials,
    only: Record<string, string> = {},
  ): Promise<Entity[]> {
    const all: Entity[] = [];
    for (let offset = 0; ; offset += PAGE) {
      const { items } = await this.o.catalog.getEntities(
        { filter: { kind: ['ADR', 'RFC'], ...only }, offset, limit: PAGE },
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
    asked?: Asked,
  ): Promise<RecordResult> {
    let limit = this.limits.get(target);
    if (!limit) {
      limit = pLimit(this.o.config(target).concurrency);
      this.limits.set(target, limit);
    }
    return limit(async () => {
      const entityRef = refOf(entity);
      // whatever goes wrong stays with this record: the others are still sent (BE-PUB-15)
      let before: string | undefined;
      let result: PublishResult;
      try {
        before = (await this.o.store.get(entityRef, target))?.lastStatus;
        result = await this.attempt(credentials, target, entity, units, asked);
      } catch (error) {
        result = { status: 'failed', reason: failureCause(error) };
      }
      this.report(entity, target, result, before);
      try {
        await this.o.audit(entityRef, target, result);
      } catch (error) {
        this.o.logger.warn(
          `Publishing ${entityRef} to ${target} could not be audited: ${failureCause(
            error,
          )}`,
        );
      }
      return { entityRef, ...result };
    });
  }

  /**
   * Says which record did not arrive whole, the file it came from and why (BE-PUB-16). A record refused on every
   * scheduled run is said once, and one that is switched off is not said at all.
   */
  private report(
    entity: Entity,
    target: string,
    { status, reason, warnings = [] }: PublishResult,
    before: string | undefined,
  ): void {
    const refusedAnew =
      status === 'refused' && reason !== 'disabled' && before !== 'refused';
    if (status !== 'failed' && !refusedAnew && !warnings.length) return;
    const file =
      entity.metadata.annotations?.['decisions.backstage.io/source-location'];
    this.o.logger.warn(
      `Publishing ${refOf(entity)}${
        file ? ` (${file})` : ''
      } to ${target}: ${status}${reason ? `: ${failureCause(reason)}` : ''}${
        warnings.length ? ` [${warnings.join(', ')}]` : ''
      }`,
    );
  }

  private async attempt(
    credentials: BackstageCredentials,
    target: string,
    entity: Entity,
    units: OrgUnit[],
    asked: Asked = {},
  ): Promise<PublishResult> {
    const publisher = this.o.publisher(target) as DecisionRecordPublisher;
    const config = this.o.config(target);
    const entityRef = refOf(entity);
    const repo = repoPublish(entity);
    const lineage = chain(entity, units);
    const unit = lineage[0]?.settings?.confluence;
    const home = repo.space ?? spaceOf(lineage, config);
    const space = asked.space ?? home;
    // the request first, then the repository's page, then the nearest org unit's
    const repoParent = space === home ? repo.parentPageId : undefined;
    const under = named(asked, repoParent) ?? parentOf(lineage, config, space);
    // the levels the parent page stands for are not made again below it
    const at = lineage.findIndex(u => u.id === under?.under);
    const below = at < 0 ? lineage : lineage.slice(0, at);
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
      record = await this.record(credentials, entity, below, config, {
        unit: lineage[0]?.name,
        // a new layout or parent page publishes the record again, so its page moves
        layout: JSON.stringify([publisher.layoutKey, under?.parentPageId]),
      });
    } catch (e) {
      return { status: 'failed', reason: failureCause(e) };
    }
    const settings = {
      enabled: repo.enabled ?? unit?.enabled ?? true,
      mode: repo.mode ?? unit?.mode ?? config.mode,
      target: {
        space,
        parentPageId: under?.parentPageId,
        ...(record.visibility === 'private'
          ? privateTarget(lineage, config)
          : { allowPrivate: false }),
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
        result = { status: 'failed', reason: failureCause(e) };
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
    { backstageUrl }: PublisherConfig,
    { unit, layout }: { unit?: string; layout: string },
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
      location: (spec.location ?? 'service') as PublishableRecord['location'],
      unit,
      repo: { scm: this.o.scmOf(host), host, owner: path.join('/'), name },
      sourceUrl: viewUrl ?? '',
      backstageUrl: `${backstageUrl}/catalog/${
        entity.metadata.namespace ?? 'default'
      }/${kind.toLowerCase()}/${entity.metadata.name}`,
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
    return { ...record, contentHash: publishContentHash(record, layout) };
  }
}
