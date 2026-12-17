import { http, HttpResponse } from 'msw';
import { ConfluenceClient, ConfluenceError } from './client';
import { AUTH, BASE, ConfluenceStub } from './__testUtils__/confluenceStub';

const stub = new ConfluenceStub();
beforeAll(() => stub.server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => stub.server.close());
beforeEach(() => {
  stub.calls = [];
  stub.failWith = undefined;
});

const client = () => new ConfluenceClient(BASE, AUTH);

describe('ConfluenceClient', () => {
  it('takes an answer with no content as done', async () => {
    stub.server.use(
      http.put(
        `${BASE}/rest/api/content/100/move/before/110`,
        () => new HttpResponse(null, { status: 204 }),
      ),
    );
    await expect(
      new ConfluenceClient(BASE, AUTH).movePageBefore('100', '110'),
    ).resolves.toBeUndefined();
    stub.server.resetHandlers();
  });

  it('reads the signed-in account and a space, and a missing space is undefined', async () => {
    expect(await client().currentUser()).toEqual({ accountId: 'svc-1' });
    expect(await client().getSpace('ARCH')).toEqual({
      id: '10',
      key: 'ARCH',
      name: 'Architecture',
      homepageId: '100',
    });
    expect(await client().getSpace('NOPE')).toBeUndefined();
  });

  it('creates, reads, updates and lists pages', async () => {
    const c = client();
    const made = await c.createPage({
      spaceId: '10',
      parentId: '100',
      title: 'T',
      body: '<p>a</p>',
    });
    expect(made).toMatchObject({ title: 'T', version: 1 });
    expect(await c.getPage(made.id)).toEqual({
      id: made.id,
      parentId: '100',
      title: 'T',
      version: 1,
      body: undefined,
    });
    expect((await c.getPage(made.id, true)).body).toBe('<p>a</p>');
    expect(
      await c.updatePage(made.id, {
        title: 'T2',
        body: '<p>b</p>',
        version: 2,
      }),
    ).toMatchObject({ version: 2 });
    expect(await c.childPages('100')).toContainEqual({
      id: made.id,
      title: 'T2',
    });
  });

  it('a version conflict, a title clash and an unknown page are errors that name the status, not the token', async () => {
    const c = client();
    const made = await c.createPage({
      spaceId: '10',
      parentId: '100',
      title: 'Clash',
      body: '',
    });
    const err = await c
      .createPage({ spaceId: '10', parentId: '100', title: 'Clash', body: '' })
      .catch(e => e);
    expect(err).toBeInstanceOf(ConfluenceError);
    expect(err.status).toBe(400);
    expect(err.message).toContain('already exists');
    expect(err.message).not.toContain('tok');
    await expect(
      c.updatePage(made.id, { title: 'x', body: '', version: 9 }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(c.getPage('nope')).rejects.toMatchObject({ status: 404 });
  });

  it('a bad body from Confluence still gives a plain error', async () => {
    stub.failWith = { match: /user\/current/, status: 500 };
    await expect(client().currentUser()).rejects.toThrow(/HTTP 500: boom/);
    stub.failWith = undefined;
    const bad = new ConfluenceClient(BASE, 'Basic wrong');
    await expect(bad.currentUser()).rejects.toThrow(/HTTP 401: Unauthorized$/);
  });

  it('an error body that is not Confluence JSON, or has no title, still gives a plain message', async () => {
    stub.failWith = {
      match: /user\/current/,
      status: 502,
      body: 'Bad gateway',
    };
    await expect(client().currentUser()).rejects.toThrow(/HTTP 502$/);
    stub.failWith = {
      match: /user\/current/,
      status: 500,
      body: '{"errors":[{}]}',
    };
    await expect(client().currentUser()).rejects.toThrow(/HTTP 500$/);
  });

  it('lists an attachment that has no comment, and refuses an upload without the XSRF header', async () => {
    const p = stub.add({ spaceId: '10', title: 'nocomment' });
    p.attachments.push({ id: 'a1', title: 'x.png', comment: '' });
    expect(await client().listAttachments(p.id)).toEqual([
      { id: 'a1', title: 'x.png', comment: '' },
    ]);
    const res = await fetch(
      `${BASE}/rest/api/content/${p.id}/child/attachment`,
      {
        method: 'PUT',
        headers: { Authorization: AUTH },
        body: new FormData(),
      },
    );
    expect(res.status).toBe(403);
  });

  it('sets a property: created first, then updated', async () => {
    const c = client();
    const p = stub.add({ spaceId: '10', title: 'props' });
    await c.setProperty(p.id, 'k', { a: 1 });
    await c.setProperty(p.id, 'k', { a: 2 });
    expect(p.props.get('k')).toMatchObject({ value: { a: 2 }, version: 2 });
  });

  it('adds labels, and no labels is no call', async () => {
    const p = stub.add({ spaceId: '10', title: 'labels' });
    stub.calls = [];
    await client().addLabels(p.id, []);
    expect(stub.calls).toEqual([]);
    await client().addLabels(p.id, ['a', 'b']);
    expect([...p.labels]).toEqual(['a', 'b']);
  });

  it('sets and reads restrictions', async () => {
    const p = stub.add({ spaceId: '10', title: 'restrict' });
    await client().setRestriction(p.id, 'read', {
      groups: ['gid-platform'],
      users: [],
    });
    expect(await client().getReadRestrictions(p.id)).toEqual({
      groups: ['gid-platform'],
      users: ['svc-1'],
    });
    await client().setRestriction(p.id, 'update', {
      groups: [],
      users: ['svc-1'],
    });
    expect(p.update.users).toEqual(['svc-1']);
  });

  it('uploads and lists attachments, sending the header Confluence requires', async () => {
    const p = stub.add({ spaceId: '10', title: 'files' });
    await client().putAttachment(p.id, {
      name: 'a.png',
      type: 'image/png',
      data: Buffer.from('x'),
      comment: 'sha256:1',
    });
    await client().putAttachment(p.id, {
      name: 'a.png',
      type: 'image/png',
      data: Buffer.from('y'),
      comment: 'sha256:2',
    });
    expect(await client().listAttachments(p.id)).toEqual([
      expect.objectContaining({ title: 'a.png', comment: 'sha256:2' }),
    ]);
  });

  it('follows the next link of a paged list', async () => {
    const c = client();
    const home = stub.add({ spaceId: '10', title: 'paged home' });
    for (let i = 0; i < 3; i++)
      stub.add({ spaceId: '10', parentId: home.id, title: `kid ${i}` });
    // serve the children in two pages
    stub.server.use(
      http.get(`${BASE}/api/v2/pages/${home.id}/children`, ({ request }) => {
        const cursor = new URL(request.url).searchParams.get('cursor');
        return cursor
          ? HttpResponse.json({ results: [{ id: '3', title: 'kid 2' }] })
          : HttpResponse.json({
              results: [
                { id: '1', title: 'kid 0' },
                { id: '2', title: 'kid 1' },
              ],
              _links: {
                next: `/wiki/api/v2/pages/${home.id}/children?cursor=abc`,
              },
            });
      }),
    );
    expect((await c.childPages(home.id)).map(p => p.title)).toEqual([
      'kid 0',
      'kid 1',
      'kid 2',
    ]);
    stub.server.resetHandlers();
    expect(await c.getSpace('ARCH')).toBeDefined();
  });

  it('finds a group id by its exact name, and not by part of it', async () => {
    expect(await client().groupId('platform')).toBe('gid-platform');
    expect(await client().groupId('plat')).toBeUndefined();
    expect(await client().groupId('nobody')).toBeUndefined();
  });

  it('checks a permission', async () => {
    const p = stub.add({ spaceId: '10', title: 'perm' });
    stub.canDelete = false;
    expect(await client().can(p.id, 'svc-1', 'update')).toBe(true);
    expect(await client().can(p.id, 'svc-1', 'delete')).toBe(false);
  });

  it('has no way to delete a page', () => {
    expect(
      Object.getOwnPropertyNames(ConfluenceClient.prototype).filter(n =>
        /delete|remove|trash/i.test(n),
      ),
    ).toEqual([]);
  });
});

describe('ConfluenceClient rate limits (T-CONF-API-1)', () => {
  const limited = (headers: Record<string, string>[], finalStatus = 200) => {
    const waits: number[] = [];
    let n = 0;
    const doFetch = (async () => {
      const h = headers[n++];
      return h === undefined
        ? new Response(JSON.stringify({ accountId: 'svc-1' }), {
            status: finalStatus,
          })
        : new Response('{}', { status: 429, headers: h });
    }) as unknown as typeof fetch;
    const c = new ConfluenceClient(BASE, AUTH, doFetch, async ms => {
      waits.push(ms);
    });
    return { c, waits, sent: () => n };
  };

  it('waits for Retry-After seconds, then sends the request again', async () => {
    const { c, waits, sent } = limited([{ 'Retry-After': '3' }]);
    expect(await c.currentUser()).toEqual({ accountId: 'svc-1' });
    expect(waits).toEqual([3000]);
    expect(sent()).toBe(2);
  });

  it('understands a Retry-After date', async () => {
    const when = new Date(Date.now() + 10_000).toUTCString();
    const { c, waits } = limited([{ 'Retry-After': when }]);
    await c.currentUser();
    expect(waits[0]).toBeGreaterThan(0);
    expect(waits[0]).toBeLessThanOrEqual(10_000);
  });

  it('backs off 2, 4, 8 seconds without a header, and fails after 3 retries', async () => {
    const { c, waits, sent } = limited([{}, {}, {}, {}]);
    await expect(c.currentUser()).rejects.toMatchObject({ status: 429 });
    expect(waits).toEqual([2000, 4000, 8000]);
    expect(sent()).toBe(4);
  });

  it('never waits more than 60 seconds, and retries a 503 that has Retry-After', async () => {
    const { c, waits } = limited([
      { 'Retry-After': '600' },
      { 'Retry-After': 'soon' },
    ]);
    await c.currentUser();
    expect(waits).toEqual([60_000, 4000]);
    let n = 0;
    const doFetch = (async () =>
      n++ === 0
        ? new Response('{}', { status: 503, headers: { 'Retry-After': '1' } })
        : new Response('{"accountId":"a"}')) as unknown as typeof fetch;
    const w: number[] = [];
    await new ConfluenceClient(BASE, AUTH, doFetch, async ms => {
      w.push(ms);
    }).currentUser();
    expect(w).toEqual([1000]);
  });

  it('really waits (here 0 seconds) when no sleep is given', async () => {
    let n = 0;
    const doFetch = (async () =>
      n++ === 0
        ? new Response('{}', { status: 429, headers: { 'Retry-After': '0' } })
        : new Response('{"accountId":"a"}')) as unknown as typeof fetch;
    expect(
      await new ConfluenceClient(BASE, AUTH, doFetch).currentUser(),
    ).toEqual({ accountId: 'a' });
  });

  it('does not retry a 503 without Retry-After, or other errors', async () => {
    const doFetch = (async () =>
      new Response('{}', { status: 503 })) as unknown as typeof fetch;
    const w: number[] = [];
    await expect(
      new ConfluenceClient(BASE, AUTH, doFetch, async ms => {
        w.push(ms);
      }).currentUser(),
    ).rejects.toMatchObject({ status: 503 });
    expect(w).toEqual([]);
  });
});

describe('a token that can be renewed', () => {
  const user = () =>
    new Response(JSON.stringify({ accountId: 'a1' }), { status: 200 });

  it('T-CONF-AUTH-4 a 401 gets a new token and sends the request again, once', async () => {
    let token = 1;
    const sent: string[] = [];
    const auth = {
      header: async () => `Bearer T${token}`,
      invalidate: () => {
        token += 1;
      },
    };
    const reply = (ok: string) =>
      (async (_: URL, init: RequestInit) => {
        const header = (init.headers as Record<string, string>).Authorization;
        sent.push(header);
        return header === ok ? user() : new Response('', { status: 401 });
      }) as never;
    await new ConfluenceClient(BASE, auth, reply('Bearer T2')).currentUser();
    expect(sent).toEqual(['Bearer T1', 'Bearer T2']);
    sent.length = 0;
    await expect(
      new ConfluenceClient(BASE, auth, reply('never')).currentUser(),
    ).rejects.toMatchObject({ status: 401 });
    expect(sent).toEqual(['Bearer T2', 'Bearer T3']);
  });

  it('T-CONF-API-3 follows a next link that comes back through the Atlassian gateway', async () => {
    const urls: string[] = [];
    const pages = [
      {
        results: [{ id: '1', title: 'A' }],
        _links: { next: '/ex/confluence/c-1/wiki/api/v2/pages/9/children?c=2' },
      },
      { results: [{ id: '2', title: 'B' }] },
    ];
    const gateway = 'https://api.atlassian.com/ex/confluence/c-1/wiki';
    const c = new ConfluenceClient(gateway, 'Bearer t', (async (url: URL) => {
      urls.push(String(url));
      return new Response(JSON.stringify(pages.shift()), { status: 200 });
    }) as never);
    expect(await c.childPages('9')).toHaveLength(2);
    expect(urls[1]).toBe(`${gateway}/api/v2/pages/9/children?c=2`);
  });
});
