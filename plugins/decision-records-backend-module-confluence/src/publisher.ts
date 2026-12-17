import { diagramTypeOfFence } from '@gpachnanda/plugin-decision-records-common';
import {
  sha256Hex,
  type DecisionRecordPublisher,
  type PublishableRecord,
  type PublishResult,
  type PublishSettings,
} from '@gpachnanda/plugin-decision-records-node';
import {
  ConfluenceError,
  type ConfluenceClient,
  type ConfluencePage,
  type ConfluenceSpace,
} from './client';
import type { ConfluenceSettings } from './config';
import {
  folderPage,
  renderStorage,
  retireBanner,
  type DiagramImage,
} from './render/storage';

/** The page property that holds what was published, so a page can be traced back to its commit (CONF-PUB-10). */
const PROPERTY = 'decision-records';
const PARENT_TTL_MS = 60 * 60 * 1000;
const MAX_LABEL = 50;

export interface ConfluencePublisherOptions {
  settings: ConfluenceSettings;
  client: ConfluenceClient;
  /** the instance's publisher id (default: confluence) */
  id?: string;
  now?: () => number;
}

const EXTENSIONS = {
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
} as const;

/** The file to attach for a diagram: the png when there is one (CONF-PUB-8). */
function pictureOf(d: PublishableRecord['diagrams'][number]) {
  if (d.png) return { data: d.png, type: 'image/png', ext: 'png' };
  if (d.svg) return { data: d.svg, type: 'image/svg+xml', ext: 'svg' };
  if (!d.image) return undefined;
  const { data, contentType } = d.image;
  return { data, type: contentType, ext: EXTENSIONS[contentType] };
}

interface Upload {
  name: string;
  type: string;
  data: Buffer;
  comment: string;
}

const refused = (
  reason: string,
  warnings?: PublishResult['warnings'],
): PublishResult => ({
  status: 'refused',
  reason,
  ...(warnings ? { warnings } : {}),
});

function trimDashes(value: string): string {
  let start = 0;
  let end = value.length;
  while (start < end && value[start] === '-') start++;
  while (end > start && value[end - 1] === '-') end--;
  return value.slice(start, end);
}

/** `Event Bus!` becomes `event-bus`: lower case, `a-z 0-9 - _` only, at most 50 characters (CONF-PUB-9). */
function labelOf(tag: string): string {
  return trimDashes(tag.toLowerCase().replace(/[^a-z0-9_-]+/g, '-')).slice(
    0,
    MAX_LABEL,
  );
}

/** Confluence answers a page title that is already used in the space with HTTP 400. */
const isTitleClash = (e: unknown): boolean =>
  e instanceof ConfluenceError && e.status === 400;

const messageOf = (e: unknown): string => {
  if (e instanceof Error) return e.message;
  return typeof e === 'string' ? e : 'unexpected error';
};

const pathOf = (p: string) =>
  (p.startsWith('./') ? p.slice(2) : p).replace(/^\/+/, '');

interface Placement {
  record: PublishableRecord;
  parent: string;
  body: string;
}

/** A page that was written; `placed` when it is new, moved or renamed. */
interface Written {
  id: string;
  version: number;
  placed: boolean;
}

/**
 * Mirrors decision records to Confluence Cloud as read-only pages (SPEC-06, ADR008). Git stays the source of truth: a
 * page is made or updated from a record, never the other way, and no page is ever deleted (ADR015).
 */
export class ConfluencePublisher implements DecisionRecordPublisher {
  readonly id: string;
  private readonly spaces = new Map<string, ConfluenceSpace>();
  private readonly parents = new Map<
    string,
    { id: Promise<string>; at: number }
  >();
  private accountId?: string;
  /** one reordering at a time under each parent, so two pages do not move past each other */
  private readonly ordering = new Map<string, Promise<void>>();

  constructor(private readonly o: ConfluencePublisherOptions) {
    this.id = o.id ?? 'confluence';
  }

  get layoutKey(): string {
    const { pageTree, titlePattern, numberWidth } = this.o.settings;
    return JSON.stringify([pageTree, titlePattern, numberWidth]);
  }

  private now(): number {
    return (this.o.now ?? Date.now)();
  }

  async publish(
    record: PublishableRecord,
    ps: PublishSettings,
    previous?: { externalId: string; contentHash: string; version: number },
  ): Promise<PublishResult> {
    try {
      return await this.run(record, ps, previous);
    } catch (e) {
      return { status: 'failed', reason: messageOf(e) };
    }
  }

  private async run(
    record: PublishableRecord,
    ps: PublishSettings,
    previous?: { externalId: string; contentHash: string; version: number },
  ): Promise<PublishResult> {
    const { settings, client } = this.o;
    const early = this.precheck(record, ps, previous);
    if (early) return early;
    const space = await this.space(this.spaceKeyOf(ps));
    if (!space) return refused('space-not-found');
    const isPrivate = record.visibility === 'private';
    let readGroups: string[] = [];
    // with `access: space` the owner has said the space's own permissions decide who reads (CONF-PUB-15)
    if (isPrivate && ps.target.access !== 'space') {
      const ids = await this.groupIds(
        (ps.target.readGroups as string[] | undefined) ?? [],
      );
      if (!ids) return refused('restriction', ['RESTRICTION_CHECK_FAILED']);
      readGroups = ids;
    }

    let upload: Upload[] = [];
    const render = (rejected: ReadonlySet<string> = new Set()) => {
      upload = [];
      return renderStorage({
        markdown: record.markdown,
        title: record.title,
        status: {
          label: record.status.label,
          category: record.status.category,
        },
        owner: record.owner,
        deciders: record.deciders,
        date: record.date,
        repoUrl: record.sourceUrl,
        backstageUrl: record.backstageUrl,
        useDrawioMacro: settings.useDrawioMacro,
        diagramMacros: this.o.settings.diagramMacros,
        diagramImage: this.diagramLookup(record, upload, rejected),
      });
    };
    const body = render();

    const live = previous
      ? await client.getPage(previous.externalId).catch(e => {
          if (e instanceof ConfluenceError && e.status === 404)
            return undefined;
          throw e;
        })
      : undefined;
    const warnings: NonNullable<PublishResult['warnings']> = [];
    const parent = await this.parentFor(
      space,
      record,
      ps.target.parentPageId as string | undefined,
    );
    const written =
      previous && live
        ? await this.update(
            live,
            previous.version,
            { record, parent, body },
            readGroups,
            warnings,
          )
        : await this.createNew(space, parent, record, body, readGroups);
    if ('status' in written) return written;
    const { id } = written;
    let { version } = written;
    if (written.placed) {
      await this.order(parent, id);
      // moving a page can raise its version, and the next publish compares it
      version = (await client.getPage(id)).version;
    }

    const rejected = await this.attach(id, upload);
    if (rejected.size) {
      // show the source instead of a broken image (CONF-PUB-16)
      const page = await client.getPage(id);
      version = (
        await client.updatePage(id, {
          title: page.title,
          body: render(new Set(rejected.keys())),
          version: page.version + 1,
        })
      ).version;
      warnings.push('DIAGRAM_FAILED');
    }
    await client.addLabels(id, this.labels(record));
    await client.setProperty(id, PROPERTY, {
      contentHash: record.contentHash,
      gitSha: record.gitSha,
    });
    if (settings.lockEdits) {
      await client.setRestriction(id, 'update', {
        groups: [],
        users: [await this.account()],
      });
    }
    return {
      status: 'published',
      externalId: id,
      externalUrl: `${settings.baseUrl}/spaces/${space.key}/pages/${id}`,
      version,
      ...(warnings.length ? { warnings } : {}),
      ...(rejected.size ? { reason: [...rejected.values()].join(', ') } : {}),
    };
  }

  /** The refusals that need no call to Confluence, and the unchanged-content skip (CONF-PUB-1, CONF-PUB-2). */
  private precheck(
    record: PublishableRecord,
    ps: PublishSettings,
    previous?: { externalId: string; contentHash: string; version: number },
  ): PublishResult | undefined {
    if (!this.o.settings.enabled || !ps.enabled) return refused('disabled');
    const spaceKey = this.spaceKeyOf(ps);
    if (!spaceKey) return refused('no-space');
    if (!this.o.settings.allowedSpaces.includes(spaceKey))
      return refused('space-not-allowed');
    if (record.visibility === 'private' && ps.target.allowPrivate !== true)
      return refused('private');
    if (previous && previous.contentHash === record.contentHash) {
      return {
        status: 'skipped-unchanged',
        externalId: previous.externalId,
        version: previous.version,
      };
    }
    return undefined;
  }

  private spaceKeyOf(ps: PublishSettings): string {
    return (
      (ps.target.space as string | undefined) ??
      this.o.settings.defaultSpace ??
      ''
    );
  }

  /** Updates a page that is still there; refuses on drift when told to stop, or when a restriction cannot be confirmed. */
  private async update(
    live: ConfluencePage,
    publishedVersion: number,
    { record, parent, body }: Placement,
    readGroups: string[],
    warnings: NonNullable<PublishResult['warnings']>,
  ): Promise<Written | PublishResult> {
    if (live.version !== publishedVersion) {
      if (this.o.settings.onDrift === 'stop')
        return refused('drift', ['DRIFT_DETECTED']);
      warnings.push('DRIFT_DETECTED');
    }
    if (
      readGroups.length > 0 &&
      !(await this.restrictedTo(live.id, readGroups))
    ) {
      return refused('restriction', ['RESTRICTION_CHECK_FAILED']);
    }
    const updated = await this.titled(record, title =>
      this.o.client.updatePage(live.id, {
        title,
        parentId: parent,
        body,
        version: live.version + 1,
        message: 'Published from Backstage',
      }),
    );
    return {
      id: updated.id,
      version: updated.version,
      placed: live.parentId !== parent || live.title !== updated.title,
    };
  }

  /** Creates a page. A private one is created with a placeholder, restricted, checked, and only then filled (CONF-PUB-6). */
  private async createNew(
    space: ConfluenceSpace,
    parent: string,
    record: PublishableRecord,
    body: string,
    readGroups: string[],
  ): Promise<Written | PublishResult> {
    const { client } = this.o;
    // no groups for a private record means the space's permissions decide (CONF-PUB-15)
    if (record.visibility !== 'private' || readGroups.length === 0) {
      const made = await this.create(space, parent, record, body);
      return { id: made.id, version: made.version, placed: true };
    }
    const made = await this.create(space, parent, record, '<p>Publishing…</p>');
    await client.setRestriction(made.id, 'read', {
      groups: readGroups,
      users: [],
    });
    if (!(await this.restrictedTo(made.id, readGroups))) {
      return {
        ...refused('restriction', ['RESTRICTION_CHECK_FAILED']),
        externalId: made.id,
      };
    }
    const filled = await client.updatePage(made.id, {
      title: made.title,
      body,
      version: made.version + 1,
    });
    return { id: filled.id, version: filled.version, placed: true };
  }

  /** Puts a banner on the page and keeps everything else. The page is not deleted (CONF-PUB-11). */
  async retire(
    externalId: string,
    reason: 'superseded' | 'deleted',
  ): Promise<PublishResult> {
    try {
      const page = await this.o.client.getPage(externalId, true);
      const text = `This decision is ${
        reason === 'superseded' ? 'superseded' : 'removed'
      }.`;
      const body = page.body as string;
      if (body.includes(text)) {
        return {
          status: 'skipped-unchanged',
          externalId,
          version: page.version,
        };
      }
      const updated = await this.o.client.updatePage(externalId, {
        title: page.title,
        body: `${retireBanner(
          `${text} The record in git is the source of truth.`,
        )}${body}`,
        version: page.version + 1,
        message: text,
      });
      return { status: 'published', externalId, version: updated.version };
    } catch (e) {
      return { status: 'failed', reason: messageOf(e) };
    }
  }

  /** Checks the token, read access to every allowed space and write access, without creating a page (CONF-TEST-1). */
  async testConnection(): Promise<{ ok: boolean; message: string }> {
    const { client, settings } = this.o;
    try {
      const me = await client.currentUser();
      const deletable: string[] = [];
      for (const key of settings.allowedSpaces) {
        const space = await this.space(key);
        if (!space) {
          return {
            ok: false,
            message: `The space ${key} was not found, or this account cannot read it.`,
          };
        }
        if (!(await client.can(space.homepageId, me.accountId, 'update'))) {
          return {
            ok: false,
            message: `This account cannot write to the space ${key}.`,
          };
        }
        if (await client.can(space.homepageId, me.accountId, 'delete'))
          deletable.push(key);
      }
      const spaces = settings.allowedSpaces.join(', ');
      const warning = deletable.length
        ? ` WARNING: this account can delete pages in ${deletable.join(
            ', ',
          )}. It should not (ADR015): use an account without delete permission.`
        : '';
      return {
        ok: true,
        message: `Connected as ${me.accountId}. Read and write access to ${spaces}.${warning}`,
      };
    } catch (e) {
      return { ok: false, message: messageOf(e) };
    }
  }

  private async space(key: string): Promise<ConfluenceSpace | undefined> {
    const known = this.spaces.get(key);
    if (known) return known;
    const found = await this.o.client.getSpace(key);
    if (found) this.spaces.set(key, found);
    return found;
  }

  private async account(): Promise<string> {
    this.accountId ??= (await this.o.client.currentUser()).accountId;
    return this.accountId;
  }

  /** The ids of the groups with these names, or nothing when there are none or one is unknown (fail closed). */
  private async groupIds(names: string[]): Promise<string[] | undefined> {
    if (names.length === 0) return undefined;
    const ids: string[] = [];
    for (const name of names) {
      const id = await this.o.client.groupId(name);
      if (!id) return undefined;
      ids.push(id);
    }
    return ids;
  }

  /** The page may be read by exactly these groups, and by no one but the service account (CONF-PUB-6). */
  private async restrictedTo(
    pageId: string,
    groupIds: string[],
  ): Promise<boolean> {
    const now = await this.o.client.getReadRestrictions(pageId);
    const me = await this.account();
    return (
      now.groups.length === groupIds.length &&
      groupIds.every(g => now.groups.includes(g)) &&
      now.users.every(u => u === me)
    );
  }

  private title(record: PublishableRecord): string {
    const number =
      record.number === undefined
        ? ''
        : String(record.number).padStart(this.o.settings.numberWidth, '0');
    // only a shared repository needs the unit to tell its records apart
    const unit =
      record.location === 'central'
        ? (record.unit ?? '').trim().replace(/\s+/g, '-').toUpperCase()
        : '';
    return this.o.settings.titlePattern
      .replace('{unit}-', unit ? `${unit}-` : '')
      .replace('{unit}', unit)
      .replace('-{number}', number ? `-${number}` : '')
      .replace('{number}', number)
      .replace('{KIND}', record.kind.toUpperCase())
      .replace('{kind}', record.kind)
      .replace('{title}', record.title)
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 255);
  }

  private labels(record: PublishableRecord): string[] {
    const all = [...this.o.settings.labels, ...record.tags]
      .map(labelOf)
      .filter(Boolean);
    return [...new Set(all)];
  }

  private segments(record: PublishableRecord): string[] {
    const vars: Record<string, string | undefined> = {
      org: record.orgPath[0],
      subOrg: record.orgPath[1],
      team: record.orgPath[2],
      repo: record.location === 'central' ? undefined : record.repo.name,
      kind: `${record.kind.toUpperCase()}s`,
    };
    return this.o.settings.pageTree
      .split('/')
      .map(part =>
        part.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? '').trim(),
      )
      .filter(Boolean);
  }

  /** The id of the page the record's page goes under, making the missing levels (CONF-PUB-3). */
  private async parentFor(
    space: ConfluenceSpace,
    record: PublishableRecord,
    parentPageId?: string,
  ): Promise<string> {
    const root = parentPageId ?? space.homepageId;
    let parent = root;
    const trail: string[] = [];
    for (const segment of this.segments(record)) {
      trail.push(segment);
      const key = `${space.key}|${root}|${trail.join('/')}`;
      let hit = this.parents.get(key);
      if (!hit || this.now() - hit.at >= PARENT_TTL_MS) {
        // the promise is kept, so records published at the same time wait for one page instead of each making one
        const id = this.level(space, parent, segment, [...trail]);
        hit = { id, at: this.now() };
        this.parents.set(key, hit);
        id.catch(() => this.parents.delete(key));
      }
      parent = await hit.id;
    }
    return parent;
  }

  private async level(
    space: ConfluenceSpace,
    parentId: string,
    segment: string,
    trail: string[],
  ): Promise<string> {
    const qualified =
      trail.length > 1
        ? `${segment} (${trail.slice(0, -1).join(' / ')})`
        : `${segment} (decision records)`;
    const children = await this.o.client.childPages(parentId);
    const found = children.find(
      c => c.title === segment || c.title === qualified,
    );
    if (found) return found.id;
    const body = folderPage();
    const make = (title: string) =>
      this.o.client.createPage({ spaceId: space.id, parentId, title, body });
    try {
      return (await make(segment)).id;
    } catch (e) {
      if (!isTitleClash(e)) throw e;
    }
    return (await make(qualified)).id;
  }

  /** Makes the page. */
  private create(
    space: ConfluenceSpace,
    parentId: string,
    record: PublishableRecord,
    body: string,
  ): Promise<ConfluencePage> {
    return this.titled(record, title =>
      this.o.client.createPage({ spaceId: space.id, parentId, title, body }),
    );
  }

  /** Page titles are unique in a space, so a clash is answered with the repo, then the whole path. */
  private async titled(
    record: PublishableRecord,
    write: (title: string) => Promise<ConfluencePage>,
  ): Promise<ConfluencePage> {
    const base = this.title(record);
    const titles = [
      base,
      `${base} (${record.repo.name})`,
      `${base} (${[...record.orgPath, record.repo.name].join(' / ')})`,
    ];
    for (const title of titles.slice(0, -1)) {
      try {
        return await write(title);
      } catch (e) {
        if (!isTitleClash(e)) throw e;
      }
    }
    return write(titles.at(-1) as string);
  }

  /** Puts the page before the first sibling whose title sorts after its own (CONF-PUB-14). */
  private order(parentId: string, id: string): Promise<void> {
    const turn = async () => {
      const siblings = await this.o.client.childPages(parentId);
      const mine = siblings.find(s => s.id === id)!;
      const rest = siblings.filter(s => s.id !== id);
      const next = rest.find(s => s.title.localeCompare(mine.title) > 0);
      const at = siblings.indexOf(mine);
      if (next && siblings[at + 1]?.id !== next.id) {
        await this.o.client.movePageBefore(id, next.id);
      }
    };
    const run = (this.ordering.get(parentId) ?? Promise.resolve()).then(turn);
    this.ordering.set(
      parentId,
      run.catch(() => {}),
    );
    return run;
  }

  /** Finds the image for each diagram in the markdown. Inline diagrams match by type, in order; images match by path. */
  private diagramLookup(
    record: PublishableRecord,
    upload: Upload[],
    rejected: ReadonlySet<string>,
  ): (key: string, lang: string) => DiagramImage | undefined {
    const used = new Set<number>();
    return (key, lang) => {
      const i = record.diagrams.findIndex(
        (d, n) =>
          !used.has(n) &&
          (lang === 'image'
            ? d.ref.source === 'path' &&
              d.ref.path !== undefined &&
              pathOf(d.ref.path) === pathOf(key)
            : d.ref.source === 'inline' &&
              d.ref.type === diagramTypeOfFence(lang, key)),
      );
      if (i < 0) return undefined;
      const d = record.diagrams[i];
      const file = pictureOf(d);
      if (!file) return undefined;
      used.add(i);
      const { data, type, ext } = file;
      const hash = sha256Hex(data);
      const name = `diagram-${hash.slice(0, 8)}.${ext}`;
      if (rejected.has(name)) return undefined;
      if (!upload.some(u => u.name === name)) {
        upload.push({
          name,
          type,
          data,
          comment: `sha256:${hash}`,
        });
      }
      return { filename: name, alt: d.ref.alt ?? `${record.title} diagram` };
    };
  }

  /**
   * Attaches each image once: one with the same name and hash is already there (CONF-PUB-8). An image Confluence
   * will not take is returned with its cause, and the others are still attached.
   */
  private async attach(
    pageId: string,
    files: Upload[],
  ): Promise<Map<string, string>> {
    const rejected = new Map<string, string>();
    if (files.length === 0) return rejected;
    const there = await this.o.client.listAttachments(pageId);
    for (const f of files) {
      if (there.some(a => a.title === f.name && a.comment === f.comment))
        continue;
      try {
        await this.o.client.putAttachment(pageId, f);
      } catch (e) {
        const why =
          e instanceof ConfluenceError ? `HTTP ${e.status}` : 'not sent';
        rejected.set(f.name, `${f.name} (${why})`);
      }
    }
    return rejected;
  }
}
