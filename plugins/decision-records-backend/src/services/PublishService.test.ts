import { TestDatabases, mockCredentials } from '@backstage/backend-test-utils';
import type { Entity } from '@backstage/catalog-model';
import { ConfigReader } from '@backstage/config';
import { LifecycleRegistry } from '@gpachnanda/plugin-decision-records-common';
import type {
  OrgUnit,
  PublishResult,
  PublishSettings,
  PublishableRecord,
} from '@gpachnanda/plugin-decision-records-node';
import { resolve } from 'node:path';
import {
  PublishService,
  PublishServiceOptions,
  configuredPublishers,
  publisherConfig,
} from './PublishService';
import { PublishStateStore } from './PublishStateStore';

const databases = TestDatabases.create({ ids: ['SQLITE_3'] });
const user = mockCredentials.user();

const units: OrgUnit[] = [
  { id: 'acme', name: 'Acme', type: 'org' },
  {
    id: 'pay',
    name: 'Payments',
    type: 'sub-org',
    parentId: 'acme',
    settings: { confluence: { space: 'PAY', mode: 'auto' } },
  },
  { id: 'data', name: 'Data', type: 'sub-org', parentId: 'acme' },
];

const entity = (
  name: string,
  org?: string,
  annotations: Record<string, string> = {},
  extra: Partial<Entity> = {},
): Entity => ({
  apiVersion: 'decisions.backstage.io/v1alpha1',
  kind: 'ADR',
  metadata: {
    name,
    title: `Title ${name}`,
    tags: ['t'],
    annotations: {
      'decisions.backstage.io/repo': 'github.com/acme/pay',
      'decisions.backstage.io/repo-visibility': 'internal',
      'decisions.backstage.io/content-hash': `hash-${name}`,
      ...annotations,
    },
  },
  spec: {
    number: 1,
    status: 'accepted',
    statusCategory: 'accepted',
    lifecycle: 'adr-default',
    ...(org ? { org: `group:default/${org}` } : {}),
    owner: 'group:default/team',
  },
  ...extra,
});

interface Call {
  record: PublishableRecord;
  settings: PublishSettings;
  previous?: { externalId: string; contentHash: string; version: number };
}

async function setup(
  entities: Entity[],
  over: Partial<Omit<PublishServiceOptions, 'config'>> & {
    answer?: (c: Call) => PublishResult | Promise<PublishResult>;
    settings?: Record<string, unknown>;
    retire?: (id: string) => PublishResult | Promise<PublishResult>;
    others?: Record<string, Record<string, unknown>>;
  } = {},
) {
  const knex = await databases.init('SQLITE_3');
  await knex.migrate.latest({
    directory: resolve(__dirname, '../../migrations'),
  });
  const calls: Call[] = [];
  const audits: Array<[string, string, string]> = [];
  const slept: number[] = [];
  const warned: string[] = [];
  const retired: string[][] = [];
  const answer =
    over.answer ??
    ((c: Call): PublishResult => ({
      status: 'published',
      externalId: `page-${c.record.title}`,
      externalUrl: 'https://c/p',
      version: (c.previous?.version ?? 0) + 1,
    }));
  const config = new ConfigReader({
    decisionRecords: {
      publishers: {
        confluence: {
          enabled: true,
          allowedSpaces: ['ARCH', 'PAY', 'DATA'],
          defaultSpace: 'ARCH',
          ...over.settings,
        },
        ...over.others,
      },
    },
  });
  const store = new PublishStateStore(knex);
  const ids = ['confluence', ...Object.keys(over.others ?? {})];
  const service = new PublishService({
    configured: () => ids,
    publisher: id =>
      ids.includes(id)
        ? {
            id,
            ...(over.retire
              ? {
                  retire: async (externalId: string, reason: string) => {
                    retired.push([externalId, reason]);
                    return over.retire!(externalId);
                  },
                }
              : {}),
            publish: async (record, settings, previous) => {
              const call = { record, settings, previous };
              calls.push(call);
              return answer(call);
            },
          }
        : undefined,
    publisherIds: () => ids,
    config: id => publisherConfig(config, id),
    catalog: {
      getEntityByRef: async ref =>
        entities.find(e => `adr:default/${e.metadata.name}` === ref),
      getEntities: async ({ offset, limit }) => ({
        items: entities.slice(offset, offset + limit),
      }),
    },
    body: async (_c, _k, _ns, name) => ({
      markdown: `# ${name}`,
      viewUrl: `https://git/${name}`,
    }),
    diagrams: async () => [],
    units: async () => units,
    lifecycles: new LifecycleRegistry(),
    scmOf: () => 'github',
    store,
    logger: { warn: message => warned.push(message) },
    audit: async (ref, target, r) => {
      audits.push([ref, target, r.status]);
    },
    permitted: async (_c, refs) => refs.map(() => true),
    sleep: async ms => {
      slept.push(ms);
    },
    ...over,
  });
  return { service, calls, audits, slept, store, warned, retired };
}

describe('configuredPublishers', () => {
  it('T-BE-PUB-18 names every publisher in app-config, and none when there is no section', () => {
    expect(configuredPublishers(new ConfigReader({}))).toEqual([]);
    expect(
      configuredPublishers(
        new ConfigReader({ decisionRecords: { publishers: { a: {}, b: {} } } }),
      ),
    ).toEqual(['a', 'b']);
  });
});

describe('publisherConfig', () => {
  it('is off, manual and two at a time when nothing is set', () => {
    expect(publisherConfig(new ConfigReader({}), 'confluence')).toEqual({
      enabled: false,
      mode: 'manual',
      allowedSpaces: [],
      defaultSpace: undefined,
      concurrency: 2,
      orgs: {},
      backstageUrl: '',
      privateRepos: { publish: false, access: 'groups', groups: [] },
      type: 'confluence',
      units: [],
    });
  });
});

describe('PublishService', () => {
  it('T-BE-PUB-15 one record that cannot be sent fails alone, and the log names it, its file and the cause', async () => {
    const bad = entity('b', 'pay', {
      'decisions.backstage.io/publish-confluence': 'not json: secret-content',
      'decisions.backstage.io/source-location': 'url:https://git/x/b.md',
    });
    const { service, warned } = await setup([entity('a', 'pay'), bad]);
    const { results } = await service.publishMany(user, 'confluence', {});
    expect(results.map(r => r.status)).toEqual(['published', 'failed']);
    expect(warned).toHaveLength(1);
    expect(warned[0]).toContain('adr:default/b (url:https://git/x/b.md)');
    expect(warned[0]).toContain('confluence: failed:');
    expect(warned[0]).not.toContain('secret-content');
  });

  it('T-BE-PUB-15 the scheduled job carries on past such a record, and past an audit that fails', async () => {
    const bad = entity('a', 'pay', {
      'decisions.backstage.io/publish-confluence': '{',
    });
    const { service, warned } = await setup([bad, entity('b', 'pay')], {
      audit: async () => {
        throw new Error('audit is down');
      },
    });
    const { results } = await service.autoPublish(user, 'confluence');
    expect(results.map(r => r.status)).toEqual(['failed', 'published']);
    expect(warned.join('\n')).toContain('could not be audited: audit is down');
  });

  it('T-BE-PUB-16 a refusal is logged once, not on every run, and warnings are logged', async () => {
    const answers: PublishResult[] = [
      { status: 'refused', reason: 'private' },
      { status: 'refused', reason: 'private' },
      { status: 'refused', reason: 'disabled' },
      {
        status: 'published',
        warnings: ['DIAGRAM_FAILED'],
        reason: 'd.png (HTTP 400)',
      },
    ];
    const { service, warned } = await setup([entity('a', 'pay')], {
      answer: () => answers.shift()!,
    });
    const send = () =>
      service.publishRecord(user, 'confluence', 'adr:default/a');
    await send();
    await send();
    await send();
    expect(warned).toHaveLength(1);
    await send();
    expect(warned[1]).toContain('published: d.png (HTTP 400) [DIAGRAM_FAILED]');
  });

  const secret = () =>
    entity('a', 'pay', {
      'decisions.backstage.io/repo-visibility': 'private',
    });
  const sentFor = async (settings: object, unitList: OrgUnit[] = units) => {
    const { service, calls } = await setup([secret()], {
      settings: settings as Record<string, unknown>,
      units: async () => unitList,
    });
    await service.publishRecord(user, 'confluence', 'adr:default/a');
    return calls[0].settings.target;
  };

  it('T-BE-PUB-13 private repositories stay unpublished until the owner turns them on', async () => {
    expect(await sentFor({})).toEqual({ space: 'PAY', allowPrivate: false });
    const asking = units.map(u =>
      u.id === 'pay'
        ? {
            ...u,
            settings: { confluence: { space: 'PAY', allowPrivate: true } },
          }
        : u,
    );
    expect(await sentFor({}, asking)).toMatchObject({ allowPrivate: false });
  });

  it('T-BE-PUB-14 when on, sends the groups of the nearest unit, else the configured ones, and a unit can opt out', async () => {
    const on = { privateRepos: { publish: true, groups: ['all-eng'] } };
    expect(await sentFor(on)).toEqual({
      space: 'PAY',
      allowPrivate: true,
      access: 'groups',
      readGroups: ['all-eng'],
    });
    expect(
      await sentFor({
        ...on,
        orgs: {
          pay: { readGroups: ['payments'] },
          acme: { readGroups: ['acme'] },
        },
      }),
    ).toMatchObject({ readGroups: ['payments'] });
    expect(
      await sentFor({ privateRepos: { publish: true, access: 'space' } }),
    ).toMatchObject({ allowPrivate: true, access: 'space', readGroups: [] });
    const out = units.map(u =>
      u.id === 'acme'
        ? { ...u, settings: { confluence: { allowPrivate: false } } }
        : u,
    );
    expect(await sentFor(on, out)).toEqual({
      space: 'PAY',
      allowPrivate: false,
    });
  });

  it('T-BE-PUB-12 sends the owning unit and the kind of repository, and publishes again when the layout changes', async () => {
    const central = entity('a', 'pay');
    central.spec!.location = 'central';
    let layoutKey = 'one';
    const sent: PublishableRecord[] = [];
    const { service } = await setup([central], {
      publisher: () => ({
        id: 'confluence',
        get layoutKey() {
          return layoutKey;
        },
        publish: async record => {
          sent.push(record);
          return { status: 'published', externalId: 'p', version: 1 };
        },
      }),
    });
    await service.publishRecord(user, 'confluence', 'adr:default/a');
    layoutKey = 'two';
    await service.publishRecord(user, 'confluence', 'adr:default/a');
    expect(sent[0]).toMatchObject({ location: 'central', unit: 'Payments' });
    expect(sent[1].contentHash).not.toBe(sent[0].contentHash);
  });

  it('T-BE-PUB-11 links each record back to the Backstage address readers use', async () => {
    const { service, calls } = await setup([entity('a')], {
      settings: { backstageUrl: 'https://decisions.acme.io/' },
    });
    await service.publishRecord(user, 'confluence', 'adr:default/a');
    expect(calls[0].record.backstageUrl).toBe(
      'https://decisions.acme.io/catalog/default/adr/a',
    );
    expect(
      publisherConfig(
        new ConfigReader({ app: { baseUrl: 'https://app.acme.io' } }),
        'confluence',
      ).backstageUrl,
    ).toBe('https://app.acme.io');
  });

  it('T-BE-PUB-7 sends the images of the record’s diagrams, drawn from where the record is', async () => {
    const located = entity('a');
    located.metadata.annotations!['decisions.backstage.io/source-location'] =
      'url:https://github.com/acme/a/blob/main/a.md';
    const asked: string[][] = [];
    const png = Buffer.from('p');
    const { service, calls } = await setup([located, entity('b')], {
      diagrams: async (markdown, location) => {
        asked.push([markdown, location]);
        return [{ ref: { type: 'mermaid', source: 'inline' }, png }];
      },
    });
    await service.publishRecord(user, 'confluence', 'adr:default/a');
    await service.publishRecord(user, 'confluence', 'adr:default/b');
    expect(asked).toEqual([
      ['# a', 'url:https://github.com/acme/a/blob/main/a.md'],
    ]);
    expect(calls[0].record.diagrams[0].png).toBe(png);
    expect(calls[1].record.diagrams).toEqual([]);
  });

  it('T-BE-PUB-1 refuses a publisher that is off or unknown, a space off the list and a record the caller cannot read', async () => {
    const off = await setup([entity('a')], { settings: { enabled: false } });
    await expect(
      off.service.publishRecord(user, 'confluence', 'adr:default/a'),
    ).rejects.toThrow('not turned on');
    const { service, calls } = await setup([entity('a')]);
    await expect(
      service.publishRecord(user, 'wiki', 'adr:default/a'),
    ).rejects.toThrow('not turned on');
    await expect(
      service.publishRecord(user, 'confluence', 'adr:default/a', {
        space: 'HR',
      }),
    ).rejects.toThrow('not on the allowlist');
    await expect(
      service.publishRecord(user, 'confluence', 'adr:default/nope'),
    ).rejects.toThrow('not found');
    expect(calls).toEqual([]);
  });

  it('T-BE-PUB-1 checks record.publish for each record, before it is read', async () => {
    const { service, calls } = await setup([entity('a'), entity('b')], {
      permitted: async (_c, refs) => refs.map(r => r.endsWith('/b')),
    });
    await expect(
      service.publishRecord(user, 'confluence', 'adr:default/a'),
    ).rejects.toThrow('record.publish');
    const out = await service.publishMany(user, 'confluence', {});
    expect(out.results).toEqual(
      expect.arrayContaining([
        {
          entityRef: 'adr:default/a',
          status: 'refused',
          reason: 'not-permitted',
        },
      ]),
    );
    expect(calls.map(c => c.record.entityRef)).toEqual(['adr:default/b']);
  });

  it('T-BE-PUB-1 builds the record from the entity and git, remembers the page and audits it', async () => {
    const { service, calls, audits } = await setup([entity('a', 'pay')]);
    const out = await service.publishRecord(
      user,
      'confluence',
      'adr:default/a',
    );
    expect(out).toMatchObject({
      entityRef: 'adr:default/a',
      status: 'published',
    });
    expect(calls[0].record).toMatchObject({
      kind: 'ADR',
      title: 'Title a',
      markdown: '# a',
      sourceUrl: 'https://git/a',
      orgPath: ['Acme', 'Payments'],
      repo: { scm: 'github', host: 'github.com', owner: 'acme', name: 'pay' },
      status: { id: 'accepted', label: 'Accepted' },
      visibility: 'internal',
    });
    expect(calls[0].settings.target).toMatchObject({
      space: 'PAY',
      allowPrivate: false,
    });
    expect(await service.states(user, 'adr:default/a')).toEqual([
      expect.objectContaining({
        target: 'confluence',
        space: 'PAY',
        externalId: 'page-Title a',
        version: 1,
        sourceHash: 'hash-a',
        lastStatus: 'published',
      }),
    ]);
    expect(audits).toEqual([['adr:default/a', 'confluence', 'published']]);
  });

  it('T-BE-PUB-1 treats a record without a visibility as private, and sparse entities still publish', async () => {
    const bare = entity(
      'b',
      undefined,
      {},
      {
        metadata: { name: 'b' },
        spec: { status: 'odd', statusCategory: 'open', lifecycle: 'none' },
      },
    );
    const { service, calls } = await setup([bare]);
    await service.publishRecord(user, 'confluence', 'adr:default/b');
    expect(calls[0].record).toMatchObject({
      visibility: 'private',
      title: 'b',
      status: { label: 'odd' },
      orgPath: [],
      sourceUrl: 'https://git/b',
      tags: [],
      deciders: [],
    });
  });

  it('copes with an org unit that no longer exists and a file with no view page', async () => {
    const { service, calls } = await setup([entity('a', 'ghost')], {
      body: async () => ({ markdown: 'x' }),
    });
    await service.publishRecord(user, 'confluence', 'adr:default/a');
    expect(calls[0].record).toMatchObject({ orgPath: [], sourceUrl: '' });
  });

  it('sends the page it made last time, and makes a new one in another space', async () => {
    const { service, calls } = await setup([entity('a')]);
    const go = (space?: string) =>
      service.publishRecord(user, 'confluence', 'adr:default/a', { space });
    await go();
    await go();
    await go('DATA');
    expect(calls[1].previous).toMatchObject({
      externalId: 'page-Title a',
      version: 1,
    });
    expect(calls[2].previous).toBeUndefined();
  });

  it('follows the repository config, and keeps its parent page only in its own space', async () => {
    const repo = JSON.stringify({
      space: 'DATA',
      parentPageId: '7',
      enabled: false,
      mode: 'auto',
    });
    const { service, calls } = await setup([
      entity('a', 'pay', {
        'decisions.backstage.io/publish-confluence': repo,
      }),
    ]);
    await service.publishRecord(user, 'confluence', 'adr:default/a');
    await service.publishRecord(user, 'confluence', 'adr:default/a', {
      space: 'ARCH',
    });
    expect(calls[0].settings).toEqual({
      enabled: false,
      mode: 'auto',
      target: { space: 'DATA', parentPageId: '7', allowPrivate: false },
    });
    expect(calls[1].settings.target.parentPageId).toBeUndefined();
  });

  it('keeps the last published page when a later attempt is refused', async () => {
    let n = 0;
    const { service } = await setup([entity('a')], {
      answer: () =>
        n++ === 0
          ? { status: 'published', externalId: '1', version: 1 }
          : { status: 'refused', reason: 'drift' },
    });
    await service.publishRecord(user, 'confluence', 'adr:default/a');
    await service.publishRecord(user, 'confluence', 'adr:default/a');
    expect(await service.states(user, 'adr:default/a')).toEqual([
      expect.objectContaining({ externalId: '1', lastStatus: 'refused' }),
    ]);
  });

  it('T-BE-PUB-3 tries three times, waiting longer each time, then warns', async () => {
    let n = 0;
    const { service, slept } = await setup([entity('a')], {
      answer: () => {
        if (n++ === 0) throw new Error('boom');
        return { status: 'failed', reason: 'down' };
      },
    });
    const out = await service.publishRecord(
      user,
      'confluence',
      'adr:default/a',
    );
    expect(out).toMatchObject({
      status: 'failed',
      warnings: ['PUBLISH_FAILED'],
    });
    expect(slept).toEqual([1000, 2000]);
    expect(n).toBe(3);
  });

  it('T-BE-PUB-3 stops retrying as soon as an attempt works, and reports a record it cannot read from git', async () => {
    let n = 0;
    const ok = await setup([entity('a')], {
      answer: () =>
        n++ === 0
          ? { status: 'failed', warnings: ['DRIFT_DETECTED'] }
          : { status: 'skipped-unchanged', externalId: '1', version: 1 },
    });
    expect(
      await ok.service.publishRecord(user, 'confluence', 'adr:default/a'),
    ).toMatchObject({ status: 'skipped-unchanged' });
    const gone = await setup([entity('a')], {
      body: async () => {
        throw new Error('no file');
      },
    });
    expect(
      await gone.service.publishRecord(user, 'confluence', 'adr:default/a'),
    ).toMatchObject({ status: 'failed', reason: 'no file' });
    expect(gone.calls).toEqual([]);
  });

  it('T-BE-PUB-9 sends a record to the space and parent page of the nearest org that names them', async () => {
    const { service, calls } = await setup(
      [entity('p', 'pay'), entity('d', 'data'), entity('root', 'acme')],
      {
        settings: {
          orgs: {
            acme: { space: 'DATA', parentPageId: '100' },
            data: { parentPageId: '200' },
          },
        },
      },
    );
    const sent = () =>
      Object.fromEntries(
        calls
          .splice(0)
          .map(c => [
            c.record.title,
            [
              c.settings.target.space,
              c.settings.target.parentPageId,
              c.record.orgPath.join('/'),
            ],
          ]),
      );
    await service.publishMany(user, 'confluence', {});
    expect(sent()).toEqual({
      // a space of its own, so the parent page of another space does not apply
      'Title p': ['PAY', undefined, 'Acme/Payments'],
      // inherits the space, and names a parent that stands for it
      'Title d': ['DATA', '200', ''],
      'Title root': ['DATA', '100', ''],
    });
    expect(
      (await service.targets()).orgs.map(o => o.publishers.confluence),
    ).toMatchObject([
      { space: 'DATA', parentPageId: '100' },
      { space: 'PAY' },
      { space: 'DATA', parentPageId: '200' },
    ]);
  });

  it('T-BE-PUB-10 the request can name the parent page, for all records or for one org', async () => {
    const { service, calls } = await setup([entity('p', 'pay')]);
    const sent = () =>
      calls
        .splice(0)
        .map(c => [c.settings.target.parentPageId, c.record.orgPath.join('/')]);
    await service.publishMany(user, 'confluence', { parent: '7' });
    expect(sent()).toEqual([['7', 'Acme/Payments']]);
    await service.publishMany(user, 'confluence', {
      orgs: [{ org: 'acme', parent: '8' }],
    });
    expect(sent()).toEqual([['8', 'Payments']]);
    await service.publishRecord(user, 'confluence', 'adr:default/p', {
      parent: '9',
    });
    expect(sent()).toEqual([['9', 'Acme/Payments']]);
  });

  it('T-BE-PUB-4 one request publishes two orgs to two spaces', async () => {
    const { service, calls } = await setup([
      entity('p', 'pay'),
      entity('d', 'data'),
      entity('root', 'acme'),
      entity('none'),
    ]);
    const spaces = () =>
      Object.fromEntries(
        calls.splice(0).map(c => [c.record.title, c.settings.target.space]),
      );
    await service.publishMany(user, 'confluence', {
      space: 'ARCH',
      orgs: [{ org: 'pay' }, { org: 'data', space: 'DATA' }],
    });
    expect(spaces()).toEqual({ 'Title p': 'ARCH', 'Title d': 'DATA' });
    await service.publishMany(user, 'confluence', { orgs: [{ org: 'acme' }] });
    expect(spaces()).toEqual({
      'Title p': 'PAY',
      'Title d': 'ARCH',
      'Title root': 'ARCH',
    });
    const all = await service.publishMany(user, 'confluence', {});
    expect(all.results).toHaveLength(4);
  });

  it('T-BE-PUB-4 refuses an unknown org or a space off the list before anything is sent', async () => {
    const { service, calls } = await setup([entity('p', 'pay')]);
    await expect(
      service.publishMany(user, 'confluence', { orgs: [{ org: 'x' }] }),
    ).rejects.toThrow('Unknown org unit');
    await expect(
      service.publishMany(user, 'confluence', {
        orgs: [{ org: 'pay', space: 'HR' }],
      }),
    ).rejects.toThrow('allowlist');
    expect(calls).toEqual([]);
  });

  it('T-BE-PUB-20 publishes the named records only, once each, and answers for every one named', async () => {
    const { service, calls } = await setup(
      [entity('a', 'pay'), entity('b'), entity('c')],
      { permitted: async (_c, refs) => refs.map(r => !r.endsWith('/c')) },
    );
    const { results } = await service.publishMany(user, 'confluence', {
      records: [
        'adr:default/a',
        'adr:default/a',
        'adr:default/c',
        'adr:default/nope',
      ],
    });
    expect(results.map(r => [r.entityRef, r.status, r.reason])).toEqual([
      ['adr:default/a', 'published', undefined],
      ['adr:default/c', 'refused', 'not-permitted'],
      ['adr:default/nope', 'refused', 'not-found'],
    ]);
    expect(calls.map(c => c.record.entityRef)).toEqual(['adr:default/a']);
  });

  it('T-BE-PUB-20 refuses a named record that another instance serves, and sends it to a chosen space', async () => {
    const { service, calls } = await setup(
      [entity('a', 'pay'), entity('b', 'data')],
      {
        others: { wiki: { type: 'confluence', enabled: true, units: ['pay'] } },
      },
    );
    const { results } = await service.publishMany(user, 'confluence', {
      records: ['adr:default/a', 'adr:default/b'],
      space: 'DATA',
    });
    expect(results.map(r => r.reason)).toEqual(['other-instance', undefined]);
    expect(calls.map(c => c.settings.target.space)).toEqual(['DATA']);
  });

  describe('superseded records (BE-PUB-21)', () => {
    const supersede = (e: Entity) => {
      (e.spec as Record<string, unknown>).statusCategory = 'superseded';
    };
    const banner = (id: string): PublishResult => ({
      status: 'published',
      externalId: id,
      version: 2,
    });

    it('T-BE-PUB-21 gives a published page the banner once, in manual mode too', async () => {
      const a = entity('a');
      const { service, retired, store, audits } = await setup(
        [a, entity('b'), entity('never-published')],
        { retire: banner },
      );
      await service.publishRecord(user, 'confluence', 'adr:default/a');
      await service.publishRecord(user, 'confluence', 'adr:default/b');
      await service.retireSuperseded(user, 'confluence');
      expect(retired).toEqual([]);
      supersede(a);
      await service.retireSuperseded(user, 'confluence');
      await service.retireSuperseded(user, 'confluence');
      expect(retired).toEqual([['page-Title a', 'superseded']]);
      expect(await store.get('adr:default/a', 'confluence')).toMatchObject({
        lastStatus: 'retired',
        version: 2,
        externalId: 'page-Title a',
      });
      expect(audits.at(-1)).toEqual([
        'adr:default/a',
        'confluence',
        'published',
      ]);
    });

    it('T-BE-PUB-21 leaves a hand edit detectable, and a page that already says so unchanged', async () => {
      const a = entity('a');
      const b = entity('b');
      supersede(a);
      supersede(b);
      const { service, store, audits } = await setup([a, b], {
        retire: id =>
          id === 'page-Title a'
            ? { status: 'published', externalId: id, version: 7 }
            : { status: 'skipped-unchanged', externalId: id, version: 9 },
      });
      await service.publishMany(user, 'confluence', {});
      const before = audits.length;
      await service.retireSuperseded(user, 'confluence');
      for (const ref of ['adr:default/a', 'adr:default/b'])
        expect(await store.get(ref, 'confluence')).toMatchObject({
          lastStatus: 'retired',
          version: 1,
        });
      expect(audits).toHaveLength(before + 1);
    });

    it('T-BE-PUB-21 says a failure once, tries again, and stops nothing else', async () => {
      const a = entity('a');
      const b = entity('b');
      supersede(a);
      supersede(b);
      const { service, retired, warned, store } = await setup([a, b], {
        retire: id => {
          if (id === 'page-Title a') throw new Error('boom');
          return { status: 'failed', reason: 'gone' };
        },
      });
      await service.publishMany(user, 'confluence', {});
      await service.retireSuperseded(user, 'confluence');
      await service.retireSuperseded(user, 'confluence');
      expect(retired).toHaveLength(4);
      expect(warned).toHaveLength(2);
      expect(await store.get('adr:default/a', 'confluence')).toMatchObject({
        lastStatus: 'retire-failed',
        version: 1,
      });
    });

    it('T-BE-PUB-21 leaves a page alone when its unit has publishing off, and a record never published', async () => {
      const a = entity('a', 'quiet');
      const b = entity('b');
      supersede(a);
      supersede(b);
      const { service, retired, store } = await setup([a, b], {
        retire: banner,
        units: async () => [
          {
            id: 'quiet',
            name: 'Quiet',
            type: 'org',
            settings: { confluence: { enabled: false } },
          },
        ],
      });
      await store.save({
        entityRef: 'adr:default/a',
        target: 'confluence',
        externalId: 'x',
        version: 1,
        lastStatus: 'published',
      });
      await service.retireSuperseded(user, 'confluence');
      expect(retired).toEqual([]);
    });

    it('T-BE-PUB-21 does nothing when the publisher is off, cannot retire, or another instance serves the record', async () => {
      const a = entity('a', 'pay');
      supersede(a);
      const off = await setup([a], {
        retire: banner,
        settings: { enabled: false },
      });
      await off.service.retireSuperseded(user, 'confluence');
      await off.service.retireSuperseded(user, 'nothing');
      expect(off.retired).toEqual([]);
      const plain = await setup([a]);
      await plain.service.publishMany(user, 'confluence', {});
      await plain.service.retireSuperseded(user, 'confluence');
      const claimed = await setup([a], {
        retire: banner,
        others: { wiki: { type: 'confluence', enabled: true, units: ['pay'] } },
      });
      await claimed.store.save({
        entityRef: 'adr:default/a',
        target: 'confluence',
        externalId: 'x',
        version: 1,
        lastStatus: 'published',
      });
      await claimed.service.retireSuperseded(user, 'confluence');
      expect(claimed.retired).toEqual([]);
    });
  });

  it('T-BE-PUB-2 the automatic run sends only changed records that are in auto mode', async () => {
    const list = [entity('p', 'pay'), entity('d', 'data')];
    const { service, calls } = await setup(list);
    expect(
      (await service.autoPublish(user, 'confluence')).results,
    ).toHaveLength(1);
    expect((await service.autoPublish(user, 'confluence')).results).toEqual([]);
    list[0].metadata.annotations!['decisions.backstage.io/content-hash'] =
      'new';
    await service.autoPublish(user, 'confluence');
    expect(calls.map(c => c.record.title)).toEqual(['Title p', 'Title p']);
  });

  it('T-BE-PUB-2 the automatic run does nothing while the publisher is off or absent, and follows the global mode', async () => {
    const off = await setup([entity('a')], { settings: { enabled: false } });
    expect((await off.service.autoPublish(user, 'confluence')).results).toEqual(
      [],
    );
    expect((await off.service.autoPublish(user, 'wiki')).results).toEqual([]);
    const all = await setup([entity('a')], { settings: { mode: 'auto' } });
    expect(
      (await all.service.autoPublish(user, 'confluence')).results,
    ).toHaveLength(1);
  });

  it('T-BE-PUB-5 lists where each org would publish, with no credential', async () => {
    const { service } = await setup([], {
      settings: { auth: { cloud: { apiToken: 'secret' } } },
    });
    const out = await service.targets();
    expect(out.publishers).toEqual([
      {
        id: 'confluence',
        enabled: true,
        mode: 'manual',
        allowedSpaces: ['ARCH', 'PAY', 'DATA'],
        defaultSpace: 'ARCH',
      },
    ]);
    expect(out.orgs.find(o => o.id === 'pay')?.publishers.confluence).toEqual({
      space: 'PAY',
      mode: 'auto',
    });
    expect(out.orgs.find(o => o.id === 'data')?.publishers.confluence).toEqual({
      space: 'ARCH',
      mode: 'manual',
    });
    expect(JSON.stringify(out)).not.toContain('secret');
  });

  it('T-BE-PUB-6 sends no more than `concurrency` records at once, and reads the catalog in pages', async () => {
    let now = 0;
    let most = 0;
    const many = Array.from({ length: 501 }, (_, i) => entity(`r${i}`));
    const { service } = await setup(many, {
      answer: async () => {
        most = Math.max(most, ++now);
        await new Promise(r => setImmediate(r));
        now--;
        return { status: 'published', externalId: '1', version: 1 };
      },
    });
    const out = await service.publishMany(user, 'confluence', {});
    expect(out.results).toHaveLength(501);
    expect(most).toBe(2);
  });
});

describe('PublishService with several instances (BE-PUB-17)', () => {
  const eu = {
    type: 'confluence',
    enabled: true,
    allowedSpaces: ['ARCH', 'PAY'],
    defaultSpace: 'ARCH',
    units: ['pay'],
  };
  const records = () => [
    entity('a', 'pay'),
    entity('b', 'data'),
    entity('c'),
    entity('d', 'acme'),
  ];
  const sent = (results: Array<{ entityRef: string }>) =>
    results.map(r => r.entityRef.slice('adr:default/'.length));

  it('T-BE-PUB-17 an instance that lists units takes only theirs, and the others take the rest', async () => {
    const { service } = await setup(records(), { others: { eu } });
    expect(sent((await service.publishMany(user, 'eu', {})).results)).toEqual([
      'a',
    ]);
    expect(
      sent((await service.publishMany(user, 'confluence', {})).results),
    ).toEqual(['b', 'c', 'd']);
  });

  it('T-BE-PUB-17 a claimed record never leaves automatically or by name for another instance', async () => {
    const { service, calls } = await setup(records(), {
      others: { eu },
      settings: { mode: 'auto' },
    });
    expect(
      sent((await service.autoPublish(user, 'confluence')).results),
    ).toEqual(['b', 'c', 'd']);
    expect(
      await service.publishRecord(user, 'confluence', 'adr:default/a'),
    ).toEqual({
      entityRef: 'adr:default/a',
      status: 'refused',
      reason: 'other-instance',
    });
    expect(calls.map(c => c.record.title)).not.toContain('Title a');
  });

  it('T-BE-PUB-18 a unit claims its descendants, the nearest claim wins, and a switched off instance keeps its claim', async () => {
    const { service } = await setup(records(), {
      others: {
        all: { ...eu, units: ['acme'] },
        eu: { ...eu, enabled: false },
      },
    });
    expect(sent((await service.publishMany(user, 'all', {})).results)).toEqual([
      'b',
      'd',
    ]);
    expect(
      sent((await service.publishMany(user, 'confluence', {})).results),
    ).toEqual(['c']);
  });

  it('T-BE-PUB-18 a claim holds when the org tree does not know the unit', async () => {
    const { service } = await setup(records(), {
      others: { eu },
      units: async () => [],
    });
    expect(
      sent((await service.publishMany(user, 'confluence', {})).results),
    ).toEqual(['b', 'c', 'd']);
  });

  it('T-BE-PUB-18 another kind of publisher is not affected by the claims', async () => {
    const { service } = await setup(records(), {
      others: { eu, wiki: { enabled: true } },
    });
    expect(sent((await service.publishMany(user, 'wiki', {})).results)).toEqual(
      ['a', 'b', 'c', 'd'],
    );
  });

  it('T-BE-PUB-19 the targets say which instance serves each unit', async () => {
    const { service } = await setup([], { others: { eu } });
    const { orgs } = await service.targets();
    expect(orgs.map(o => [o.id, Object.keys(o.publishers)])).toEqual([
      ['acme', ['confluence']],
      ['pay', ['eu']],
      ['data', ['confluence']],
    ]);
  });

  it('T-BE-PUB-19 a listed unit that does not exist is warned about once', async () => {
    const { service, warned } = await setup([], {
      others: { eu: { ...eu, units: ['pya'] } },
    });
    await service.autoPublish(user, 'eu');
    await service.autoPublish(user, 'eu');
    expect(warned).toEqual([
      'decisionRecords.publishers.eu.units names "pya", which is not an org unit',
    ]);
  });
});
