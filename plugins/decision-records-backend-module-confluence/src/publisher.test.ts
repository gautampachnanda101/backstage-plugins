import type {
  PublishableRecord,
  PublishSettings,
} from '@gpachnanda/plugin-decision-records-node';
import { ConfluenceClient } from './client';
import type { ConfluenceSettings } from './config';
import { ConfluencePublisher } from './publisher';
import { AUTH, BASE, ConfluenceStub } from './__testUtils__/confluenceStub';

const stub = new ConfluenceStub();
beforeAll(() => stub.server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => stub.server.close());
beforeEach(() => {
  stub.calls = [];
  stub.failWith = undefined;
  stub.canDelete = false;
  stub.ignoreRestrictions = false;
});

const settings = (
  over: Partial<ConfluenceSettings> = {},
): ConfluenceSettings => ({
  enabled: true,
  baseUrl: BASE,
  apiUrl: BASE,
  privateRepos: { publish: false, access: 'groups', groups: [] },
  deployment: 'cloud',
  auth: { kind: 'cloud', email: 'svc@acme.io', apiToken: 'tok' },
  allowedSpaces: ['ARCH', 'PAY'],
  defaultSpace: 'ARCH',
  mode: 'manual',
  labels: ['architecture-decision', 'backstage-managed'],
  pageTree: '{org}/{subOrg}/{repo}',
  titlePattern: '{KIND}-{number} {title}',
  numberWidth: 1,
  onDrift: 'overwrite-and-audit',
  lockEdits: false,
  useDrawioMacro: false,
  concurrency: 2,
  ...over,
});

const publisher = (
  over: Partial<ConfluenceSettings> = {},
  now?: () => number,
) =>
  new ConfluencePublisher({
    settings: settings(over),
    client: new ConfluenceClient(BASE, AUTH),
    ...(now ? { now } : {}),
  });

let n = 0;
const record = (over: Partial<PublishableRecord> = {}): PublishableRecord => {
  n++;
  return {
    entityRef: `adr:default/rec-${n}`,
    kind: 'ADR',
    title: `Use Kafka ${n}`,
    number: n,
    status: { id: 'accepted', label: 'Accepted', category: 'accepted' },
    orgPath: ['Acme', 'Payments'],
    location: 'service',
    unit: 'Payments',
    repo: {
      scm: 'github',
      host: 'github.com',
      owner: 'acme',
      name: `pay-${n}`,
    },
    sourceUrl: 'https://github.com/acme/pay/blob/main/adr/1.md',
    backstageUrl: `https://backstage.acme.io/catalog/default/adr/rec-${n}`,
    gitSha: 'sha-1',
    markdown: '# Context\n\nWe need events.',
    diagrams: [],
    tags: ['Event Bus!'],
    owner: 'team-pay',
    deciders: ['ana'],
    visibility: 'internal',
    contentHash: `hash-${n}-a`,
    ...over,
  };
};

const ps = (
  target: Record<string, unknown> = {},
  over: Partial<PublishSettings> = {},
): PublishSettings => ({
  enabled: true,
  mode: 'manual',
  target: { space: 'ARCH', ...target },
  ...over,
});

describe('ConfluencePublisher', () => {
  it('T-CONF-PUB-1 refuses when the module is off, the space is not allowed, or there is no space', async () => {
    const r = record();
    expect(await publisher({ enabled: false }).publish(r, ps())).toMatchObject({
      status: 'refused',
      reason: 'disabled',
    });
    expect(
      await publisher().publish(r, ps({}, { enabled: false })),
    ).toMatchObject({ status: 'refused', reason: 'disabled' });
    expect(await publisher().publish(r, ps({ space: 'SECRET' }))).toMatchObject(
      { status: 'refused', reason: 'space-not-allowed' },
    );
    expect(
      await publisher({ defaultSpace: undefined }).publish(
        r,
        ps({ space: undefined }),
      ),
    ).toMatchObject({ status: 'refused', reason: 'no-space' });
    expect(stub.calls).toEqual([]);
  });

  it('T-CONF-PUB-1 a private record is refused unless the org allows it', async () => {
    const r = record({ visibility: 'private' });
    expect(await publisher().publish(r, ps())).toMatchObject({
      status: 'refused',
      reason: 'private',
    });
    expect(stub.calls).toEqual([]);
  });

  it('T-CONF-PUB-4 creates the page under the org tree, then updates it with the version incremented', async () => {
    const p = publisher();
    const r = record();
    const created = await p.publish(r, ps());
    expect(created).toMatchObject({ status: 'published', version: 1 });
    const page = stub.pages.get(created.externalId!)!;
    expect(page.title).toBe(`ADR-${r.number} ${r.title}`);
    const repoPage = stub.pages.get(page.parentId!)!;
    expect(repoPage.title).toBe(r.repo.name);
    const subOrg = stub.pages.get(repoPage.parentId!)!;
    expect(subOrg.title).toBe('Payments');
    expect(stub.pages.get(subOrg.parentId!)!.title).toBe('Acme');
    expect(page.body).toContain('We need events.');
    expect(created.externalUrl).toBe(`${BASE}/spaces/ARCH/pages/${page.id}`);

    const changed = { ...r, markdown: 'Changed.', contentHash: 'hash-new' };
    const updated = await p.publish(changed, ps(), {
      externalId: page.id,
      contentHash: r.contentHash,
      version: 1,
    });
    expect(updated).toMatchObject({
      status: 'published',
      version: 2,
      externalId: page.id,
    });
    expect(page.body).toContain('Changed.');
    expect(
      stub.calls.filter(c => /^PUT \/api\/v2\/pages\/\d+$/.test(c)),
    ).toHaveLength(1);
  });

  it('T-CONF-PUB-2 unchanged content makes no calls at all', async () => {
    const r = record();
    stub.calls = [];
    const out = await publisher().publish(r, ps(), {
      externalId: '1',
      contentHash: r.contentHash,
      version: 3,
    });
    expect(out).toEqual({
      status: 'skipped-unchanged',
      externalId: '1',
      version: 3,
    });
    expect(stub.calls).toEqual([]);
  });

  it('T-CONF-API-2 a second record in the same repo looks up no space and creates no parent again', async () => {
    const p = publisher();
    const repo = record().repo;
    await p.publish(record({ repo }), ps());
    stub.calls = [];
    const out = await p.publish(record({ repo }), ps());
    expect(out.status).toBe('published');
    expect(stub.calls.filter(c => /spaces|user\/current/.test(c))).toEqual([]);
    expect(
      stub.calls.filter(
        c =>
          (c.startsWith('POST ') && c.includes('/pages ')) ||
          c.endsWith('/api/v2/pages'),
      ),
    ).toHaveLength(1);
  });

  it('T-CONF-PUB-9 records published at the same time share one parent tree', async () => {
    const p = publisher();
    const repo = { ...record().repo, name: 'together' };
    stub.calls = [];
    const out = await Promise.all([
      p.publish(record({ repo }), ps()),
      p.publish(record({ repo }), ps()),
    ]);
    expect(out.map(o => o.status)).toEqual(['published', 'published']);
    const titles = [...stub.pages.values()].map(x => x.title);
    expect(titles.filter(t => t.startsWith('together'))).toEqual(['together']);
  });

  it('T-CONF-PUB-3 the parent tree is created once and reused, and a clash between two repos is made unique', async () => {
    const p = publisher();
    const a = record({
      repo: {
        scm: 'github',
        host: 'github.com',
        owner: 'acme',
        name: 'shared-tree',
      },
    });
    const b = record({
      repo: {
        scm: 'github',
        host: 'github.com',
        owner: 'acme',
        name: 'shared-tree',
      },
    });
    await p.publish(a, ps());
    stub.calls = [];
    await p.publish(b, ps());
    expect(
      stub.calls.filter(
        c => c.startsWith('POST /api/v2/pages') && !c.includes('properties'),
      ),
    ).toHaveLength(1);
    // the parents are known; the one list read puts the new page in order
    expect(stub.calls.filter(c => c.includes('/children'))).toHaveLength(1);
  });

  it('T-CONF-PUB-3 finds the parents it made before, after a restart and when the cache has expired', async () => {
    let t = 0;
    const p = publisher({}, () => t);
    const a = record({
      repo: {
        scm: 'github',
        host: 'github.com',
        owner: 'acme',
        name: 'cache-test',
      },
    });
    await p.publish(a, ps());
    const before = [...stub.pages.values()].length;
    t = 2 * 60 * 60 * 1000;
    const b = record({
      repo: {
        scm: 'github',
        host: 'github.com',
        owner: 'acme',
        name: 'cache-test',
      },
    });
    stub.calls = [];
    await p.publish(b, ps());
    expect(stub.calls.some(c => c.includes('/children'))).toBe(true);
    expect([...stub.pages.values()]).toHaveLength(before + 1);
  });

  it('T-CONF-PUB-3 puts a page below the parent page that the org names', async () => {
    const parent = stub.add({
      spaceId: '10',
      parentId: '100',
      title: 'Org parent',
    });
    const out = await publisher({ pageTree: '{repo}' }).publish(
      record(),
      ps({ parentPageId: parent.id }),
    );
    expect(
      stub.pages.get(stub.pages.get(out.externalId!)!.parentId!)!.parentId,
    ).toBe(parent.id);
  });

  it('T-CONF-PUB-3 skips the tree levels a record does not have, and names {team} and {kind}', async () => {
    const out = await publisher({
      pageTree: '{org}/{subOrg}/{team}/{kind}',
    }).publish(record({ orgPath: ['Solo'] }), ps());
    const kind = stub.pages.get(stub.pages.get(out.externalId!)!.parentId!)!;
    expect(kind.title).toBe('ADRs');
    expect(stub.pages.get(kind.parentId!)!.title).toBe('Solo');
    const withTeam = await publisher({ pageTree: '{team}' }).publish(
      record({ orgPath: ['A', 'B', 'Team C'], kind: 'RFC' }),
      ps(),
    );
    expect(
      stub.pages.get(stub.pages.get(withTeam.externalId!)!.parentId!)!.title,
    ).toBe('Team C');
  });

  it('T-CONF-PUB-3 the title is made unique when another repo already has a page with it', async () => {
    const one = record({ title: 'Same title', number: 7 });
    const two = record({
      title: 'Same title',
      number: 7,
      repo: {
        scm: 'github',
        host: 'github.com',
        owner: 'acme',
        name: 'other-repo',
      },
    });
    const a = await publisher().publish(one, ps());
    const b = await publisher().publish(two, ps());
    expect(b.status).toBe('published');
    expect(stub.pages.get(a.externalId!)!.title).toBe('ADR-7 Same title');
    expect(stub.pages.get(b.externalId!)!.title).toBe(
      'ADR-7 Same title (other-repo)',
    );
  });

  it('T-CONF-PUB-3 a record without a number has no dangling dash in its title', async () => {
    const out = await publisher().publish(
      record({ number: undefined, title: 'No number' }),
      ps(),
    );
    expect(stub.pages.get(out.externalId!)!.title).toBe('ADR No number');
  });

  const titlesUnder = (parent: string) =>
    [...stub.pages.values()]
      .filter(p => p.parentId === parent)
      .sort((a, b) => a.position - b.position)
      .map(p => p.title);
  const pageOf = (r: { externalId?: string }) =>
    stub.pages.get(r.externalId as string)!;

  it('T-CONF-PUB-12 a central repository has no folder of its own and names the unit and padded number in the title', async () => {
    const p = publisher({
      pageTree: '{org}/{subOrg}/{team}/{repo}',
      titlePattern: '{unit}-{KIND}-{number} {title}',
      numberWidth: 4,
    });
    const orgPath = ['Globex', 'Money', 'Cards Core'];
    const central = await p.publish(
      record({
        location: 'central',
        orgPath,
        unit: 'Cards Core',
        number: 7,
        title: 'Tokenise',
      }),
      ps(),
    );
    expect(pageOf(central).title).toBe('CARDS-CORE-ADR-0007 Tokenise');
    expect(stub.pages.get(pageOf(central).parentId!)!.title).toBe('Cards Core');

    const service = await p.publish(
      record({
        orgPath,
        unit: 'Cards Core',
        number: 7,
        title: 'Use gRPC',
        repo: {
          scm: 'github',
          host: 'github.com',
          owner: 'globex',
          name: 'cards-api',
        },
      }),
      ps(),
    );
    expect(pageOf(service).title).toBe('ADR-0007 Use gRPC');
    expect(stub.pages.get(pageOf(service).parentId!)!.title).toBe('cards-api');
  });

  it('T-CONF-PUB-13 a page published before moves and takes its new title when the layout changes', async () => {
    const r = record({
      location: 'central',
      orgPath: ['Initech', 'Payroll'],
      unit: 'Payroll',
      number: 3,
      title: 'Pay monthly',
    });
    const before = await publisher({ pageTree: '{org}/{repo}' }).publish(
      { ...r, location: 'service' },
      ps(),
    );
    const after = await publisher({
      pageTree: '{org}/{subOrg}',
      titlePattern: '{unit}-{KIND}-{number} {title}',
      numberWidth: 4,
    }).publish({ ...r, contentHash: 'moved' }, ps(), {
      externalId: before.externalId!,
      contentHash: r.contentHash,
      version: before.version!,
    });
    expect(after.externalId).toBe(before.externalId);
    expect(pageOf(after).title).toBe('PAYROLL-ADR-0003 Pay monthly');
    expect(stub.pages.get(pageOf(after).parentId!)!.title).toBe('Payroll');
    expect(after.version).toBe(pageOf(after).version);
  });

  it('T-CONF-PUB-14 pages under one parent are kept in title order, even when published together', async () => {
    const p = publisher({ numberWidth: 4, pageTree: '{org}' });
    const of = (number: number) =>
      record({ orgPath: ['Umbrella'], number, title: `Order ${number}` });
    await p.publish(of(4), ps());
    const made = await Promise.all(
      [2, 5, 1, 3].map(x => p.publish(of(x), ps())),
    );
    expect(titlesUnder(pageOf(made[0]).parentId!)).toEqual([
      'ADR-0001 Order 1',
      'ADR-0002 Order 2',
      'ADR-0003 Order 3',
      'ADR-0004 Order 4',
      'ADR-0005 Order 5',
    ]);
  });

  it('T-CONF-PUB-12 a shared record that no unit owns sits at the top, with no unit in its title', async () => {
    const orphan = await publisher({
      pageTree: '{org}/{repo}',
      titlePattern: '{unit}-{KIND}-{number} {title}',
    }).publish(
      record({
        location: 'central',
        orgPath: [],
        unit: undefined,
        number: 2,
        title: 'Nobody owns this',
      }),
      ps(),
    );
    expect(pageOf(orphan).title).toBe('ADR-2 Nobody owns this');
    expect(pageOf(orphan).parentId).toBe('100');
  });

  it('T-CONF-PUB-13 its layout key follows the tree, the title pattern and the number width', () => {
    const base = publisher().layoutKey;
    for (const over of [
      { pageTree: '{org}' },
      { titlePattern: '{title}' },
      { numberWidth: 6 },
    ]) {
      expect(publisher(over).layoutKey).not.toBe(base);
    }
  });

  it('T-CONF-PUB-13 a new title that is taken is made unique on update too', async () => {
    const r = record({ title: 'Cache at the edge', number: 1 });
    const made = await publisher().publish(r, ps());
    stub.add({ spaceId: '10', parentId: '100', title: 'Cache at the edge' });
    const renamed = await publisher({ titlePattern: '{title}' }).publish(
      { ...r, contentHash: 'renamed' },
      ps(),
      {
        externalId: made.externalId!,
        contentHash: r.contentHash,
        version: made.version!,
      },
    );
    expect(renamed.status).toBe('published');
    expect(pageOf(renamed).title).toBe(`Cache at the edge (${r.repo.name})`);
  });

  it('T-CONF-PUB-14 a failed move fails that publish only, and the next page still takes its place', async () => {
    const p = publisher({ pageTree: '{org}', numberWidth: 4 });
    const of = (number: number) =>
      record({ orgPath: ['Hooli'], number, title: `Step ${number}` });
    const last = await p.publish(of(9), ps());
    stub.failWith = { match: /\/move\//, status: 500 };
    expect((await p.publish(of(2), ps())).status).toBe('failed');
    stub.failWith = undefined;
    expect((await p.publish(of(1), ps())).status).toBe('published');
    expect(titlesUnder(pageOf(last).parentId!)[0]).toBe('ADR-0001 Step 1');
  });

  it('T-CONF-PUB-5 drift: overwrite-and-audit continues with a warning, stop refuses', async () => {
    const r = record();
    const first = await publisher().publish(r, ps());
    const page = stub.pages.get(first.externalId!)!;
    page.version = 5; // someone edited it in Confluence
    const next = { ...r, contentHash: 'changed-1' };
    const overwritten = await publisher().publish(next, ps(), {
      externalId: page.id,
      contentHash: r.contentHash,
      version: 1,
    });
    expect(overwritten).toMatchObject({
      status: 'published',
      version: 6,
      warnings: ['DRIFT_DETECTED'],
    });

    page.version = 9;
    const stopped = await publisher({ onDrift: 'stop' }).publish(
      { ...r, contentHash: 'changed-2' },
      ps(),
      {
        externalId: page.id,
        contentHash: 'changed-1',
        version: 6,
      },
    );
    expect(stopped).toMatchObject({
      status: 'refused',
      reason: 'drift',
      warnings: ['DRIFT_DETECTED'],
    });
    expect(page.version).toBe(9);
  });

  it('T-CONF-PUB-4 a page that was removed in Confluence is made again', async () => {
    const r = record();
    const out = await publisher().publish(
      { ...r, contentHash: 'again' },
      ps(),
      { externalId: 'gone', contentHash: r.contentHash, version: 2 },
    );
    expect(out).toMatchObject({ status: 'published', version: 1 });
    expect(out.externalId).not.toBe('gone');
  });

  it('T-CONF-PUB-6 a private record: restrictions are set before the content, then checked on every update', async () => {
    const r = record({ visibility: 'private', contentHash: 'p1' });
    const target = { allowPrivate: true, readGroups: ['payments-team'] };
    const created = await publisher().publish(r, ps(target));
    const page = stub.pages.get(created.externalId!)!;
    expect(created).toMatchObject({ status: 'published', version: 2 });
    expect(page.read.groups).toEqual(['gid-payments-team']);
    const madeAt = stub.calls.lastIndexOf('POST /api/v2/pages');
    const restrictedAt = stub.calls.findIndex(c =>
      /^PUT \/rest\/api\/content\/\d+\/restriction$/.test(c),
    );
    const filledAt = stub.calls.findIndex(c =>
      /^PUT \/api\/v2\/pages\/\d+$/.test(c),
    );
    expect(madeAt).toBeGreaterThan(-1);
    expect(restrictedAt).toBeGreaterThan(madeAt);
    expect(filledAt).toBeGreaterThan(restrictedAt);

    const again = await publisher().publish(
      { ...r, contentHash: 'p2' },
      ps(target),
      { externalId: page.id, contentHash: 'p1', version: 2 },
    );
    expect(again.status).toBe('published');

    page.read = {
      groups: ['gid-payments-team', 'gid-everyone'],
      users: ['svc-1'],
    }; // widened
    const widened = await publisher().publish(
      { ...r, contentHash: 'p3' },
      ps(target),
      { externalId: page.id, contentHash: 'p2', version: 3 },
    );
    expect(widened).toMatchObject({
      status: 'refused',
      reason: 'restriction',
      warnings: ['RESTRICTION_CHECK_FAILED'],
    });

    page.read = { groups: [], users: [] }; // missing
    const missing = await publisher().publish(
      { ...r, contentHash: 'p4' },
      ps(target),
      { externalId: page.id, contentHash: 'p2', version: 3 },
    );
    expect(missing).toMatchObject({ status: 'refused', reason: 'restriction' });

    page.read = {
      groups: ['gid-payments-team'],
      users: ['svc-1', 'someone-else'],
    };
    const extraUser = await publisher().publish(
      { ...r, contentHash: 'p5' },
      ps(target),
      { externalId: page.id, contentHash: 'p2', version: 3 },
    );
    expect(extraUser).toMatchObject({
      status: 'refused',
      reason: 'restriction',
    });
  });

  it('T-CONF-PUB-15 a private record left to the space permissions is published without a page restriction', async () => {
    stub.calls = [];
    const out = await publisher().publish(
      record({ visibility: 'private' }),
      ps({ allowPrivate: true, access: 'space' }),
    );
    expect(out.status).toBe('published');
    expect(stub.calls.filter(c => c.includes('/restriction'))).toEqual([]);
  });

  it('T-CONF-PUB-6 a private record with nobody to read it is refused, and nothing is created', async () => {
    stub.calls = [];
    const out = await publisher().publish(
      record({ visibility: 'private' }),
      ps({ allowPrivate: true }),
    );
    expect(out).toMatchObject({
      status: 'refused',
      reason: 'restriction',
      warnings: ['RESTRICTION_CHECK_FAILED'],
    });
    expect(stub.calls.filter(c => c.startsWith('POST /api/v2/pages$'))).toEqual(
      [],
    );
    expect(stub.calls.some(c => c === 'POST /api/v2/pages')).toBe(false);
  });

  it('T-CONF-COV-3 with lockEdits only the service account may edit', async () => {
    const out = await publisher({ lockEdits: true }).publish(record(), ps());
    expect(stub.pages.get(out.externalId!)!.update).toEqual({
      groups: [],
      users: ['svc-1'],
    });
  });

  it('without lockEdits no edit restriction is set', async () => {
    const out = await publisher().publish(record(), ps());
    expect(stub.pages.get(out.externalId!)!.update).toEqual({
      groups: [],
      users: [],
    });
  });

  it('T-CONF-COV-4 labels are normalised, limited to 50 characters, and joined with the configured labels', async () => {
    const out = await publisher().publish(
      record({ tags: ['Event Bus!', 'x'.repeat(60), '  ', '!!!'] }),
      ps(),
    );
    const labels = [...stub.pages.get(out.externalId!)!.labels];
    expect(labels).toEqual([
      'architecture-decision',
      'backstage-managed',
      'event-bus',
      'x'.repeat(50),
    ]);
  });

  it('T-CONF-COV-5 the page properties hold the content hash and the git sha', async () => {
    const r = record({ gitSha: 'abc123' });
    const out = await publisher().publish(r, ps());
    expect(
      stub.pages.get(out.externalId!)!.props.get('decision-records')?.value,
    ).toEqual({
      contentHash: r.contentHash,
      gitSha: 'abc123',
    });
  });

  it('T-CONF-PUB-7 attaches each diagram image once: a second publish with the same image uploads nothing', async () => {
    const r = record({
      markdown: '```mermaid\ngraph TD\n  A-->B\n```',
      diagrams: [
        {
          ref: { type: 'mermaid', source: 'inline', alt: 'A to B' },
          svg: Buffer.from('<svg/>'),
          png: Buffer.from('png-bytes'),
        },
      ],
    });
    const out = await publisher().publish(r, ps());
    const page = stub.pages.get(out.externalId!)!;
    expect(page.attachments).toHaveLength(1);
    expect(page.attachments[0].title).toMatch(/^diagram-[0-9a-f]{8}\.png$/);
    expect(page.attachments[0].comment).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(page.body).toContain(`ri:filename="${page.attachments[0].title}"`);
    expect(page.body).toContain('ac:alt="A to B"');

    stub.calls = [];
    await publisher().publish({ ...r, contentHash: 'again-2' }, ps(), {
      externalId: page.id,
      contentHash: r.contentHash,
      version: 1,
    });
    expect(
      stub.calls.filter(
        c =>
          c.startsWith('PUT /rest/api/content') &&
          c.endsWith('child/attachment'),
      ),
    ).toEqual([]);
  });

  it('T-CONF-PUB-16 an image Confluence rejects becomes its source on the page; the record is still published', async () => {
    stub.failWith = { match: /child\/attachment$/, status: 400 };
    const out = await publisher().publish(
      record({
        markdown: '```mermaid\ngraph TD\n  A-->B\n```',
        diagrams: [
          {
            ref: { type: 'mermaid', source: 'inline' },
            png: Buffer.from('png-bytes'),
          },
        ],
      }),
      ps(),
    );
    stub.failWith = undefined;
    expect(out).toMatchObject({
      status: 'published',
      warnings: ['DIAGRAM_FAILED'],
    });
    expect(out.reason).toMatch(/^diagram-[0-9a-f]{8}\.png \(HTTP 400\)$/);
    const page = stub.pages.get(out.externalId!)!;
    expect(page.body).not.toContain('ri:filename');
    expect(page.body).toContain('A-->B');
    expect(out.version).toBe(page.version);
  });

  it('T-CONF-PUB-16 an upload that never gets an answer is treated the same', async () => {
    const put = jest
      .spyOn(ConfluenceClient.prototype, 'putAttachment')
      .mockRejectedValueOnce(new Error('socket hang up'));
    const out = await publisher().publish(
      record({
        title: 'No answer',
        markdown: '```mermaid\ngraph TD\n```',
        diagrams: [
          {
            ref: { type: 'mermaid', source: 'inline' },
            png: Buffer.from('other-bytes'),
          },
        ],
      }),
      ps(),
    );
    put.mockRestore();
    expect(out.reason).toContain('(not sent)');
  });

  it('T-CONF-PUB-7 an svg is used when there is no png; a changed image is uploaded again; a diagram with no image falls back to code and a link', async () => {
    const svgOnly = record({
      markdown: '```plantuml\nA -> B\n```\n\n```mermaid\ngraph TD\n```',
      diagrams: [
        {
          ref: { type: 'plantuml', source: 'inline' },
          svg: Buffer.from('<svg>1</svg>'),
        },
      ],
    });
    const out = await publisher().publish(svgOnly, ps());
    const page = stub.pages.get(out.externalId!)!;
    expect(page.attachments[0].title).toMatch(/\.svg$/);
    expect(page.body).toContain('View diagram in Backstage');
    expect(page.body).toContain('graph TD');

    const changed = {
      ...svgOnly,
      contentHash: 'img-2',
      diagrams: [
        {
          ref: { type: 'plantuml' as const, source: 'inline' as const },
          svg: Buffer.from('<svg>2</svg>'),
        },
      ],
    };
    await publisher().publish(changed, ps(), {
      externalId: page.id,
      contentHash: svgOnly.contentHash,
      version: 1,
    });
    expect(page.attachments).toHaveLength(2);
  });

  it('T-CONF-PUB-7 an image the markdown points at by path is matched by that path', async () => {
    const r = record({
      markdown: '![Flow](./img/flow.png)',
      diagrams: [
        {
          ref: {
            type: 'image',
            source: 'path',
            path: 'img/flow.png',
            alt: 'Flow',
          },
          png: Buffer.from('flow'),
        },
      ],
    });
    const out = await publisher().publish(r, ps());
    expect(stub.pages.get(out.externalId!)!.body).toContain(
      '<ac:image ac:alt="Flow">',
    );
  });

  it('T-CONF-PUB-4 a failure from Confluence is a failed result, not an exception, and has no secret in it', async () => {
    stub.failWith = { match: /POST \/api\/v2\/pages$/, status: 500 };
    const out = await publisher().publish(record(), ps());
    expect(out.status).toBe('failed');
    expect(out.reason).toMatch(/HTTP 500/);
    expect(out.reason).not.toContain('tok');
  });

  it('T-CONF-PUB-4 a failure that is not from Confluence is a failed result too', async () => {
    const broken = new ConfluencePublisher({
      settings: settings(),
      client: {
        getSpace: async () => {
          throw new Error('socket hang up');
        },
      } as never,
    });
    expect(await broken.publish(record(), ps())).toMatchObject({
      status: 'failed',
      reason: 'socket hang up',
    });
  });

  it('T-CONF-PUB-4 a space that does not exist is refused', async () => {
    const out = await publisher({ allowedSpaces: ['GONE'] }).publish(
      record(),
      ps({ space: 'GONE' }),
    );
    expect(out).toMatchObject({ status: 'refused', reason: 'space-not-found' });
  });

  it('a title already used in the space is answered with the repo, and then with the whole path', async () => {
    const a = record({ title: 'Clash3', number: 3 });
    stub.add({ spaceId: '10', title: 'ADR-3 Clash3' });
    stub.add({ spaceId: '10', title: `ADR-3 Clash3 (${a.repo.name})` });
    const out = await publisher().publish(a, ps());
    expect(stub.pages.get(out.externalId!)!.title).toBe(
      `ADR-3 Clash3 (Acme / Payments / ${a.repo.name})`,
    );
  });

  it('a parent page title used elsewhere in the space is made unique with its place in the tree', async () => {
    stub.add({ spaceId: '10', title: 'Taken' });
    stub.add({ spaceId: '10', title: 'Dup' });
    const out = await publisher({ pageTree: '{org}/{subOrg}' }).publish(
      record({ orgPath: ['Taken', 'Dup'] }),
      ps(),
    );
    const sub = stub.pages.get(stub.pages.get(out.externalId!)!.parentId!)!;
    expect(sub.title).toBe('Dup (Taken)');
    expect(stub.pages.get(sub.parentId!)!.title).toBe(
      'Taken (decision records)',
    );
  });

  it('an error that is not a title clash is not retried under another title', async () => {
    const p = publisher();
    const repo = {
      scm: 'github' as const,
      host: 'github.com',
      owner: 'acme',
      name: 'no-retry',
    };
    await p.publish(record({ repo }), ps());
    stub.calls = [];
    stub.failWith = { match: /POST \/api\/v2\/pages$/, status: 500 };
    const out = await p.publish(record({ repo }), ps());
    expect(out.status).toBe('failed');
    expect(stub.calls.filter(c => c === 'POST /api/v2/pages')).toHaveLength(1);
  });

  it('T-CONF-PUB-4 a failure reading the page that was published before is a failed result', async () => {
    const r = record();
    const first = await publisher().publish(r, ps());
    stub.failWith = { match: /GET \/api\/v2\/pages\/\d+$/, status: 500 };
    const out = await publisher().publish({ ...r, contentHash: 'x' }, ps(), {
      externalId: first.externalId!,
      contentHash: r.contentHash,
      version: 1,
    });
    expect(out).toMatchObject({ status: 'failed' });
  });

  it('T-CONF-PUB-6 restrictions that Confluence did not apply refuse the record and keep the content out', async () => {
    stub.ignoreRestrictions = true;
    const out = await publisher().publish(
      record({ visibility: 'private' }),
      ps({ allowPrivate: true, readGroups: ['payments-team'] }),
    );
    expect(out).toMatchObject({
      status: 'refused',
      reason: 'restriction',
      warnings: ['RESTRICTION_CHECK_FAILED'],
    });
    expect(stub.pages.get(out.externalId!)!.body).toBe('<p>Publishing…</p>');
  });

  it('T-CONF-PUB-6 a group that does not exist refuses a private record', async () => {
    const out = await publisher().publish(
      record({ visibility: 'private' }),
      ps({ allowPrivate: true, readGroups: ['nobody'] }),
    );
    expect(out).toMatchObject({ status: 'refused', reason: 'restriction' });
  });

  it('T-CONF-PUB-7 diagrams with no usable image fall back, and the same image is attached once', async () => {
    const same = Buffer.from('<svg>same</svg>');
    const r = record({
      markdown:
        '![p](a.png)\n\n```mermaid\ng\n```\n\n```mermaid\ng\n```\n\n```plantuml\nx\n```',
      diagrams: [
        { ref: { type: 'image', source: 'path' }, png: Buffer.from('p') },
        { ref: { type: 'mermaid', source: 'inline' }, svg: same },
        { ref: { type: 'mermaid', source: 'inline' }, svg: same },
        { ref: { type: 'plantuml', source: 'inline' } },
      ],
    });
    const out = await publisher().publish(r, ps());
    const page = stub.pages.get(out.externalId!)!;
    expect(page.attachments).toHaveLength(1);
    expect(page.body).toContain('View diagram in Backstage');
  });

  it('T-CONF-PUB-10 matches a fence by the diagram type it stands for, and an @startuml block', async () => {
    const r = record({
      markdown:
        '```puml\nA -> B\n```\n\n```dot\ndigraph {}\n```\n\n@startuml\nB -> C\n@enduml',
      diagrams: [
        { ref: { type: 'plantuml', source: 'inline' }, png: Buffer.from('1') },
        { ref: { type: 'graphviz', source: 'inline' }, png: Buffer.from('2') },
        { ref: { type: 'plantuml', source: 'inline' }, png: Buffer.from('3') },
      ],
    });
    const out = await publisher().publish(r, ps());
    const page = stub.pages.get(out.externalId!)!;
    expect(page.attachments).toHaveLength(3);
    expect(page.body).not.toContain('@startuml');
    expect(page.body).not.toContain('ac:name="code"');
  });

  it('T-CONF-PUB-11 attaches a jpeg, gif or webp image from the repository with its own type', async () => {
    const r = record({
      markdown: '![a](a.jpg)\n\n![b](b.gif)\n\n![c](c.webp)',
      diagrams: (['jpeg', 'gif', 'webp'] as const).map((type, i) => ({
        ref: {
          type: 'image' as const,
          source: 'path' as const,
          path: ['a.jpg', 'b.gif', 'c.webp'][i],
        },
        image: {
          data: Buffer.from(type),
          contentType: `image/${type}` as const,
        },
      })),
    });
    const out = await publisher().publish(r, ps());
    const titles = stub.pages
      .get(out.externalId!)!
      .attachments.map(a => a.title);
    expect(titles.map(title => title.split('.')[1]).sort()).toEqual([
      'gif',
      'jpg',
      'webp',
    ]);
  });

  it('a thrown value that is not an error is still reported as a failed result', async () => {
    const odd = new ConfluencePublisher({
      settings: settings(),
      client: { getSpace: async () => Promise.reject('plain text') } as never,
    });
    expect(await odd.publish(record(), ps())).toMatchObject({
      status: 'failed',
      reason: 'plain text',
    });
    const num = new ConfluencePublisher({
      settings: settings(),
      client: { getSpace: async () => Promise.reject(42) } as never,
    });
    expect(await num.publish(record(), ps())).toMatchObject({
      reason: 'unexpected error',
    });
  });

  it('T-CONF-PUB-8 retire adds a banner and never deletes', async () => {
    const out = await publisher().publish(record(), ps());
    const page = stub.pages.get(out.externalId!)!;
    stub.calls = [];
    const retired = await publisher().retire!(page.id, 'superseded');
    expect(retired).toMatchObject({ status: 'published', version: 2 });
    expect(page.body).toContain('This decision is superseded');
    expect(page.body).toContain('We need events.');
    expect(stub.calls.filter(c => c.startsWith('DELETE'))).toEqual([]);

    const removed = await publisher().retire!(page.id, 'deleted');
    expect(removed.status).toBe('published');
    expect(page.body).toContain('This decision is removed');
    expect(page.version).toBe(3);
    // the same reason twice is no new version
    await publisher().retire!(page.id, 'deleted');
    expect(page.version).toBe(3);
  });

  it('T-CONF-PUB-8 retire of a page that is gone, or a failure, is a failed result', async () => {
    expect(await publisher().retire!('missing', 'superseded')).toMatchObject({
      status: 'failed',
    });
  });

  it('T-CONF-COV-7 testConnection reports ok for read and write, and warns when the account may delete', async () => {
    const ok = await publisher().testConnection!();
    expect(ok).toEqual({
      ok: true,
      message: 'Connected as svc-1. Read and write access to ARCH, PAY.',
    });
    stub.canDelete = true;
    const warn = await publisher().testConnection!();
    expect(warn.ok).toBe(true);
    expect(warn.message).toMatch(/WARNING.*delete.*ARCH, PAY/);
  });

  it('T-CONF-COV-7 testConnection fails when a space is missing, or the token is wrong', async () => {
    const missing = await publisher({ allowedSpaces: ['ARCH', 'NOPE'] })
      .testConnection!();
    expect(missing).toEqual({
      ok: false,
      message: 'The space NOPE was not found, or this account cannot read it.',
    });
    const bad = new ConfluencePublisher({
      settings: settings(),
      client: new ConfluenceClient(BASE, 'Basic wrong'),
    });
    expect((await bad.testConnection!()).ok).toBe(false);
    stub.canDelete = false;
  });

  it('T-CONF-COV-7 testConnection fails when the account cannot write to a space', async () => {
    const noWrite = new ConfluencePublisher({
      settings: settings({ allowedSpaces: ['ARCH'] }),
      client: Object.assign(new ConfluenceClient(BASE, AUTH), {
        can: async () => false,
      }),
    });
    expect(await noWrite.testConnection!()).toEqual({
      ok: false,
      message: 'This account cannot write to the space ARCH.',
    });
  });
});
