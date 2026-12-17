import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

export const BASE = 'http://localhost:8099/wiki';
export const AUTH = `Basic ${Buffer.from('svc@acme.io:tok').toString(
  'base64',
)}`;

/** One request the stub answered, kept so that it can be checked against Atlassian's definitions (CONF-STUB-3). */
export interface Exchange {
  method: string;
  /** below the site, for example /api/v2/pages/100 */
  path: string;
  query: Record<string, string>;
  /** the JSON body, or the field names of a multipart one */
  body?: unknown;
  status: number;
  response?: unknown;
}

/** A list the older API answers with. */
const list = (results: unknown[]) => ({
  results,
  start: 0,
  limit: 200,
  size: results.length,
  _links: {},
});

export interface StubOptions {
  /** the site's address, or the gateway's for a cloud id */
  base?: string;
  /** which `Authorization` header is let in (default: the service account's email and token) */
  authorize?: (header: string | null) => boolean;
}

export interface StubPage {
  id: string;
  spaceId: string;
  parentId?: string;
  title: string;
  body: string;
  version: number;
  /** where the page is among its siblings, lowest first */
  position: number;
  props: Map<string, { id: string; value: unknown; version: number }>;
  labels: Set<string>;
  read: { groups: string[]; users: string[] };
  update: { groups: string[]; users: string[] };
  attachments: Array<{
    id: string;
    title: string;
    comment: string;
    /** the file, in base64, and its media type: the local preview shows them */
    data?: string;
    type?: string;
  }>;
}

/** A stub of Confluence Cloud: it keeps pages in memory and answers the calls the publisher makes. It records every call so tests can count them. */
export class ConfluenceStub {
  readonly server: ReturnType<typeof setupServer>;
  readonly spaces = [
    { id: '10', key: 'ARCH', name: 'Architecture', homepageId: '100' },
    { id: '11', key: 'PAY', name: 'Payments', homepageId: '110' },
  ];
  readonly pages = new Map<string, StubPage>();
  calls: string[] = [];
  /** Accounts the stub says may delete, for the connection test. */
  /** Groups the site knows, by name. Their ids are `gid-<name>`. */
  readonly groups = ['payments-team', 'everyone', 'platform'];
  canDelete = false;
  /** When set, a restriction that is sent is not applied, as if Confluence ignored it. */
  ignoreRestrictions = false;
  failWith?: { match: RegExp; status: number; body?: string };
  private seq = 1000;
  readonly exchanges: Exchange[] = [];
  private readonly base: string;
  private readonly authorize: (header: string | null) => boolean;

  constructor(options: StubOptions = {}) {
    this.base = options.base ?? BASE;
    this.authorize = options.authorize ?? (header => header === AUTH);
    for (const s of this.spaces) {
      this.add({ id: s.homepageId, spaceId: s.id, title: `${s.name} home` });
    }
    this.server = setupServer(...this.handlers());
  }

  add(p: {
    id?: string;
    spaceId: string;
    parentId?: string;
    title: string;
    body?: string;
  }): StubPage {
    const page: StubPage = {
      id: p.id ?? String(this.seq++),
      spaceId: p.spaceId,
      parentId: p.parentId,
      title: p.title,
      body: p.body ?? '',
      version: 1,
      position: this.pages.size,
      props: new Map(),
      labels: new Set(),
      read: { groups: [], users: [] },
      update: { groups: [], users: [] },
      attachments: [],
    };
    this.pages.set(page.id, page);
    return page;
  }

  private page(id: string | readonly string[]): StubPage | undefined {
    return this.pages.get(String(id));
  }

  private async record(request: Request, path: string, response: Response) {
    const type = request.headers.get('content-type') ?? '';
    let body: unknown;
    if (type.startsWith('multipart/')) {
      body = Object.fromEntries(
        [...(await request.formData()).keys()].map(k => [k, 'sent']),
      );
    } else if (type) {
      body = await request.json();
    }
    this.exchanges.push({
      method: request.method,
      path,
      query: Object.fromEntries(new URL(request.url).searchParams),
      body,
      status: response.status,
      response: await response.clone().json(),
    });
  }

  handlers() {
    const api = (
      m: 'get' | 'post' | 'put' | 'delete',
      path: string,
      fn: (a: any) => any,
    ) =>
      http[m](`${this.base}${path}`, async (a: any) => {
        const url = new URL(a.request.url);
        const below = url.pathname.slice(new URL(this.base).pathname.length);
        const line = `${a.request.method} ${below}`;
        this.calls.push(line);
        if (!this.authorize(a.request.headers.get('authorization'))) {
          return HttpResponse.json(
            { message: 'Unauthorized' },
            { status: 401 },
          );
        }
        if (a.params.id !== undefined && !this.pages.has(String(a.params.id))) {
          return HttpResponse.json({ message: 'not found' }, { status: 404 });
        }
        if (this.failWith?.match.test(line)) {
          return this.failWith.body === undefined
            ? HttpResponse.json(
                { message: 'boom' },
                { status: this.failWith.status },
              )
            : new HttpResponse(this.failWith.body, {
                status: this.failWith.status,
              });
        }
        const sent = a.request.clone();
        const response = await fn(a);
        await this.record(sent, below, response);
        return response;
      });
    return [
      api('get', '/rest/api/user/current', () =>
        HttpResponse.json({ type: 'known', accountId: 'svc-1' }),
      ),
      api('get', '/api/v2/spaces', ({ request }: any) => {
        const key = new URL(request.url).searchParams.get('keys');
        return HttpResponse.json({
          results: this.spaces.filter(s => s.key === key),
          _links: {},
        });
      }),
      api('get', '/api/v2/pages/:id/children', ({ params }: any) =>
        HttpResponse.json({
          results: [...this.pages.values()]
            .filter(p => p.parentId === params.id)
            .sort((a, b) => a.position - b.position)
            .map(p => ({
              id: p.id,
              title: p.title,
              status: 'current',
              spaceId: p.spaceId,
            })),
          _links: {},
        }),
      ),
      api('post', '/api/v2/pages', async ({ request }: any) => {
        const b = await request.json();
        const clash = [...this.pages.values()].some(
          p => p.spaceId === b.spaceId && p.title === b.title,
        );
        if (clash) {
          return HttpResponse.json(
            {
              errors: [
                { status: 400, title: 'A page with this title already exists' },
              ],
            },
            { status: 400 },
          );
        }
        const p = this.add({
          spaceId: b.spaceId,
          parentId: b.parentId,
          title: b.title,
          body: b.body.value,
        });
        return HttpResponse.json({
          id: p.id,
          title: p.title,
          version: { number: p.version },
        });
      }),
      api('get', '/api/v2/pages/:id', ({ params, request }: any) => {
        const p = this.page(params.id)!;
        const withBody =
          new URL(request.url).searchParams.get('body-format') === 'storage';
        return HttpResponse.json({
          id: p.id,
          title: p.title,
          parentId: p.parentId,
          version: { number: p.version },
          ...(withBody ? { body: { storage: { value: p.body } } } : {}),
        });
      }),
      api('put', '/api/v2/pages/:id', async ({ params, request }: any) => {
        const p = this.page(params.id)!;
        const b = await request.json();
        if (b.version.number !== p.version + 1) {
          return HttpResponse.json(
            { message: 'version conflict' },
            { status: 409 },
          );
        }
        const taken = [...this.pages.values()].some(
          o => o !== p && o.spaceId === p.spaceId && o.title === b.title,
        );
        if (taken) {
          return HttpResponse.json(
            {
              errors: [
                { status: 400, title: 'A page with this title already exists' },
              ],
            },
            { status: 400 },
          );
        }
        if (b.parentId) p.parentId = b.parentId;
        p.title = b.title;
        p.body = b.body.value;
        p.version = b.version.number;
        return HttpResponse.json({
          id: p.id,
          title: p.title,
          version: { number: p.version },
        });
      }),
      api('get', '/api/v2/pages/:id/properties', ({ params, request }: any) => {
        const p = this.page(params.id)!;
        const key = new URL(request.url).searchParams.get('key')!;
        const e = p.props.get(key);
        return HttpResponse.json({
          results: e
            ? [
                {
                  id: e.id,
                  key,
                  value: e.value,
                  version: { number: e.version },
                },
              ]
            : [],
          _links: {},
        });
      }),
      api(
        'post',
        '/api/v2/pages/:id/properties',
        async ({ params, request }: any) => {
          const p = this.page(params.id)!;
          const b = await request.json();
          const id = String(this.seq++);
          p.props.set(b.key, { id, value: b.value, version: 1 });
          return HttpResponse.json({
            id,
            key: b.key,
            value: b.value,
            version: { number: 1 },
          });
        },
      ),
      api(
        'put',
        '/api/v2/pages/:id/properties/:pid',
        async ({ params, request }: any) => {
          const p = this.page(params.id)!;
          const b = await request.json();
          p.props.set(b.key, {
            id: String(params.pid),
            value: b.value,
            version: b.version.number,
          });
          return HttpResponse.json({
            id: String(params.pid),
            key: b.key,
            value: b.value,
            version: { number: b.version.number },
          });
        },
      ),
      api(
        'post',
        '/rest/api/content/:id/label',
        async ({ params, request }: any) => {
          const p = this.page(params.id)!;
          const sent = await request.json();
          for (const l of sent) p.labels.add(l.name);
          return HttpResponse.json(
            list(sent.map((l: any) => ({ ...l, id: l.name, label: l.name }))),
          );
        },
      ),
      api(
        'get',
        '/rest/api/content/:id/restriction/byOperation/read',
        ({ params }: any) => {
          const p = this.page(params.id)!;
          return HttpResponse.json({
            operation: 'read',
            restrictions: {
              group: list(
                p.read.groups.map(id => ({
                  type: 'group',
                  id,
                  name: id.replace('gid-', ''),
                })),
              ),
              user: list(
                p.read.users.map(accountId => ({ type: 'known', accountId })),
              ),
            },
            _expandable: {},
            _links: {},
          });
        },
      ),
      api(
        'put',
        '/rest/api/content/:id/restriction',
        async ({ params, request }: any) => {
          const p = this.page(params.id)!;
          for (const r of this.ignoreRestrictions ? [] : await request.json()) {
            const who = {
              groups: r.restrictions.group.map((g: any) => g.id),
              // Confluence always keeps the signed-in account on a restriction it sets
              users: [
                ...new Set([
                  'svc-1',
                  ...r.restrictions.user.map((u: any) => u.accountId),
                ]),
              ],
            };
            if (r.operation === 'read') p.read = who;
            else p.update = who;
          }
          return HttpResponse.json({ ...list([]), restrictionsHash: 'hash' });
        },
      ),
      api('get', '/api/v2/pages/:id/attachments', ({ params }: any) => {
        const p = this.page(params.id)!;
        return HttpResponse.json({
          results: p.attachments.map(a => ({
            id: a.id,
            title: a.title,
            ...(a.comment ? { comment: a.comment } : {}),
          })),
          _links: {},
        });
      }),
      api(
        'put',
        '/rest/api/content/:id/child/attachment',
        async ({ params, request }: any) => {
          const p = this.page(params.id)!;
          if (request.headers.get('x-atlassian-token') !== 'no-check') {
            return HttpResponse.json(
              { message: 'XSRF check failed' },
              { status: 403 },
            );
          }
          const form = await request.formData();
          const file = form.get('file') as File;
          const rest = p.attachments.filter(a => a.title !== file.name);
          const data = Buffer.from(await file.arrayBuffer()).toString('base64');
          p.attachments = [
            ...rest,
            {
              id: `att-${this.seq++}`,
              title: file.name,
              comment: String(form.get('comment')),
              data,
              type: file.type,
            },
          ];
          return HttpResponse.json(list([]));
        },
      ),
      api(
        'put',
        '/rest/api/content/:id/move/before/:target',
        ({ params }: any) => {
          const p = this.page(params.id)!;
          const target = this.page(params.target)!;
          p.parentId = target.parentId;
          p.position = target.position - 0.001;
          return HttpResponse.json({ pageId: p.id });
        },
      ),
      api('get', '/rest/api/group/picker', ({ request }: any) => {
        const q = new URL(request.url).searchParams.get('query')!;
        return HttpResponse.json(
          list(
            this.groups
              .filter(g => g.includes(q))
              .map(name => ({ name, id: `gid-${name}`, type: 'group' })),
          ),
        );
      }),
      api(
        'post',
        '/rest/api/content/:id/permission/check',
        async ({ request }: any) => {
          const b = await request.json();
          return HttpResponse.json({
            hasPermission: b.operation === 'delete' ? this.canDelete : true,
          });
        },
      ),
    ];
  }
}

const TOKEN_ENDPOINT = 'https://auth.atlassian.com/oauth/token';

/**
 * Atlassian's token endpoint for the client credentials grant (RFC 6749 §4.4): it issues tokens for one client,
 * refuses a wrong secret, and can withdraw what it has issued.
 */
export class OAuthStub {
  private readonly tokens = new Set<string>();
  requests = 0;
  // plain fields, so that Node can run this file as it is (scripts/confluence-local.mjs)
  private readonly clientId: string;
  private readonly clientSecret: string;

  constructor(clientId: string, clientSecret: string) {
    this.clientId = clientId;
    this.clientSecret = clientSecret;
  }

  readonly allows = (header: string | null) =>
    this.tokens.has(header?.replace(/^Bearer /, '') ?? '');

  revoke() {
    this.tokens.clear();
  }

  handlers() {
    return [
      http.post(TOKEN_ENDPOINT, async ({ request }) => {
        this.requests++;
        const form = new URLSearchParams(await request.text());
        if (
          form.get('grant_type') !== 'client_credentials' ||
          form.get('client_id') !== this.clientId ||
          form.get('client_secret') !== this.clientSecret
        ) {
          return HttpResponse.json({ error: 'access_denied' }, { status: 401 });
        }
        const token = `token-${this.requests}`;
        this.tokens.add(token);
        return HttpResponse.json({
          access_token: token,
          token_type: 'Bearer',
          expires_in: 3600,
        });
      }),
    ];
  }
}
