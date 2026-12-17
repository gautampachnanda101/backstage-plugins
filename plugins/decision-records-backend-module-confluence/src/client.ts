import type { Authorizer } from './auth';

/** An error from Confluence. The message names the call and the status, never a credential. */
export class ConfluenceError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = 'ConfluenceError';
  }
}

export interface ConfluencePage {
  parentId?: string;
  id: string;
  title: string;
  version: number;
  body?: string;
}

export interface ConfluenceSpace {
  id: string;
  key: string;
  name: string;
  homepageId: string;
}

export interface Restrictions {
  groups: string[];
  users: string[];
}

export interface Attachment {
  id: string;
  title: string;
  comment: string;
}

interface CallOptions {
  query?: Record<string, string>;
  json?: unknown;
  form?: FormData;
  headers?: Record<string, string>;
}

const MAX_RETRIES = 3;
const MAX_WAIT_MS = 60_000;

/** How long to wait: the Retry-After seconds or date, else 2, 4, 8 seconds; never over 60 (CONF-API-1). */
function waitMs(retryAfter: string | null, retry: number): number {
  const seconds = Number(retryAfter);
  let ms = 2000 * 2 ** retry;
  if (
    retryAfter !== null &&
    retryAfter.trim() !== '' &&
    Number.isFinite(seconds)
  ) {
    ms = seconds * 1000;
  } else if (retryAfter !== null && !Number.isNaN(Date.parse(retryAfter))) {
    ms = Math.max(0, Date.parse(retryAfter) - Date.now());
  }
  return Math.min(ms, MAX_WAIT_MS);
}

/**
 * The calls the publisher makes to Confluence Cloud: v2 where it has the feature, v1 where it does not (SPEC-06 §2).
 * There is no delete here, on purpose: this module never deletes a page (ADR015).
 */
export class ConfluenceClient {
  constructor(
    private readonly baseUrl: string,
    /** A fixed `Authorization` value, or something that renews its token. */
    private readonly authorization: string | Authorizer,
    private readonly doFetch: typeof fetch = fetch,
    private readonly sleep: (ms: number) => Promise<void> = ms =>
      new Promise(resolve => setTimeout(resolve, ms)),
  ) {}

  /** Sends a request; on 429 (or 503 with Retry-After) waits as asked and tries again, 3 times at most (CONF-API-1). */
  private async send(url: URL, init: RequestInit): Promise<Response> {
    for (let retry = 0; ; retry++) {
      const res = await this.doFetch(url, {
        ...init,
        signal: AbortSignal.timeout(30_000),
      });
      const after = res.headers.get('Retry-After');
      const limited =
        res.status === 429 || (res.status === 503 && after !== null);
      if (!limited || retry === MAX_RETRIES) {
        return res;
      }
      await res.arrayBuffer();
      await this.sleep(waitMs(after, retry));
    }
  }

  private async call(
    method: 'GET' | 'POST' | 'PUT',
    path: string,
    options: CallOptions = {},
  ): Promise<any> {
    const url = new URL(`${this.baseUrl}${path}`);
    for (const [k, v] of Object.entries(options.query ?? {})) {
      url.searchParams.set(k, v);
    }
    const auth = this.authorization;
    const attempt = async () =>
      this.send(url, {
        method,
        headers: {
          Authorization: typeof auth === 'string' ? auth : await auth.header(),
          Accept: 'application/json',
          ...(options.json === undefined
            ? {}
            : { 'Content-Type': 'application/json' }),
          ...options.headers,
        },
        body:
          options.form ??
          (options.json === undefined
            ? undefined
            : JSON.stringify(options.json)),
      });
    let res = await attempt();
    // a token can be withdrawn before it expires: get a new one and try once more (CONF-AUTH-2)
    if (res.status === 401 && typeof auth !== 'string') {
      await res.arrayBuffer();
      auth.invalidate();
      res = await attempt();
    }
    const text = await res.text();
    if (!res.ok) {
      throw new ConfluenceError(
        res.status,
        `Confluence ${method} ${path} failed with HTTP ${res.status}${describe(
          text,
        )}`,
      );
    }
    return text ? JSON.parse(text) : undefined;
  }

  /** Follows `_links.next` until there are no more results. Every list is bounded by `limit` per page. */
  private async all(
    path: string,
    query: Record<string, string>,
  ): Promise<any[]> {
    const out: any[] = [];
    let next: string | undefined = path;
    let q: Record<string, string> | undefined = { ...query, limit: '250' };
    while (next) {
      const page: any = await this.call('GET', next, { query: q });
      out.push(...page.results);
      const link: string | undefined = page._links?.next;
      // the link is from the site root, and through the gateway it starts with /ex/confluence/{cloudId}
      next = link
        ? link.replace(/^(\/ex\/confluence\/[^/]+)?\/wiki/, '')
        : undefined;
      q = undefined;
    }
    return out;
  }

  async currentUser(): Promise<{ accountId: string }> {
    const u = await this.call('GET', '/rest/api/user/current');
    return { accountId: u.accountId };
  }

  async getSpace(key: string): Promise<ConfluenceSpace | undefined> {
    const r = await this.call('GET', '/api/v2/spaces', {
      query: { keys: key },
    });
    const s = r.results?.[0];
    return (
      s && { id: s.id, key: s.key, name: s.name, homepageId: s.homepageId }
    );
  }

  async childPages(
    parentId: string,
  ): Promise<Array<{ id: string; title: string }>> {
    const r = await this.all(`/api/v2/pages/${parentId}/children`, {});
    return r.map(p => ({ id: p.id, title: p.title }));
  }

  /** Puts a page just before another one, under the same parent. */
  async movePageBefore(id: string, targetId: string): Promise<void> {
    await this.call('PUT', `/rest/api/content/${id}/move/before/${targetId}`);
  }

  async getPage(id: string, withBody = false): Promise<ConfluencePage> {
    const p = await this.call('GET', `/api/v2/pages/${id}`, {
      query: withBody ? { 'body-format': 'storage' } : {},
    });
    return {
      id: p.id,
      title: p.title,
      version: p.version.number,
      body: p.body?.storage?.value,
      parentId: p.parentId,
    };
  }

  async createPage(page: {
    spaceId: string;
    parentId: string;
    title: string;
    body: string;
  }): Promise<ConfluencePage> {
    const p = await this.call('POST', '/api/v2/pages', {
      json: {
        spaceId: page.spaceId,
        status: 'current',
        title: page.title,
        parentId: page.parentId,
        body: { representation: 'storage', value: page.body },
      },
    });
    return { id: p.id, title: p.title, version: p.version.number };
  }

  async updatePage(
    id: string,
    page: {
      title: string;
      body: string;
      version: number;
      message?: string;
      parentId?: string;
    },
  ): Promise<ConfluencePage> {
    const p = await this.call('PUT', `/api/v2/pages/${id}`, {
      json: {
        id,
        status: 'current',
        title: page.title,
        parentId: page.parentId,
        body: { representation: 'storage', value: page.body },
        version: { number: page.version, message: page.message },
      },
    });
    return { id: p.id, title: p.title, version: p.version.number };
  }

  async setProperty(
    pageId: string,
    key: string,
    value: unknown,
  ): Promise<void> {
    const found = await this.call('GET', `/api/v2/pages/${pageId}/properties`, {
      query: { key },
    });
    const existing = found.results?.[0];
    if (existing) {
      await this.call(
        'PUT',
        `/api/v2/pages/${pageId}/properties/${existing.id}`,
        {
          json: {
            key,
            value,
            version: { number: existing.version.number + 1 },
          },
        },
      );
    } else {
      await this.call('POST', `/api/v2/pages/${pageId}/properties`, {
        json: { key, value },
      });
    }
  }

  async addLabels(pageId: string, labels: string[]): Promise<void> {
    if (labels.length === 0) return;
    await this.call('POST', `/rest/api/content/${pageId}/label`, {
      json: labels.map(name => ({ prefix: 'global', name })),
    });
  }

  async getReadRestrictions(pageId: string): Promise<Restrictions> {
    const r = await this.call(
      'GET',
      `/rest/api/content/${pageId}/restriction/byOperation/read`,
    );
    return {
      groups: r.restrictions.group.results.map((g: any) => g.id),
      users: r.restrictions.user.results.map((u: any) => u.accountId),
    };
  }

  /** Sets who may read (`read`) or edit (`update`) a page. An empty list for both removes the restriction. */
  async setRestriction(
    pageId: string,
    operation: 'read' | 'update',
    who: Restrictions,
  ): Promise<void> {
    await this.call('PUT', `/rest/api/content/${pageId}/restriction`, {
      json: [
        {
          operation,
          restrictions: {
            user: who.users.map(accountId => ({ type: 'known', accountId })),
            group: who.groups.map(id => ({ type: 'group', id })),
          },
        },
      ],
    });
  }

  /** The attachments of a page, from the v2 API, which has the filename and the comment (the v1 API cannot list them). */
  async listAttachments(pageId: string): Promise<Attachment[]> {
    const r = await this.all(`/api/v2/pages/${pageId}/attachments`, {});
    return r.map(a => ({ id: a.id, title: a.title, comment: a.comment ?? '' }));
  }

  /** The id of the group with exactly this name. Confluence restricts by group id, and the repo's groups are known by name. */
  async groupId(name: string): Promise<string | undefined> {
    const r = await this.call('GET', '/rest/api/group/picker', {
      query: { query: name },
    });
    return r.results?.find((g: { name: string }) => g.name === name)?.id;
  }

  async putAttachment(
    pageId: string,
    file: { name: string; type: string; data: Buffer; comment: string },
  ): Promise<void> {
    const form = new FormData();
    form.append(
      'file',
      new Blob([new Uint8Array(file.data)], { type: file.type }),
      file.name,
    );
    form.append('comment', file.comment);
    form.append('minorEdit', 'true');
    await this.call('PUT', `/rest/api/content/${pageId}/child/attachment`, {
      form,
      headers: { 'X-Atlassian-Token': 'no-check' },
    });
  }

  /** Whether the signed-in account may do `operation` on a page. Used to check write access without creating anything. */
  async can(
    pageId: string,
    accountId: string,
    operation: 'read' | 'update' | 'delete',
  ): Promise<boolean> {
    const r = await this.call(
      'POST',
      `/rest/api/content/${pageId}/permission/check`,
      {
        json: { subject: { type: 'user', identifier: accountId }, operation },
      },
    );
    return r.hasPermission === true;
  }
}

/** The first error title from a Confluence error body, kept short, so the message says why without echoing a page. */
function describe(body: string): string {
  try {
    const j = JSON.parse(body);
    const t = j.errors?.[0]?.title ?? j.message;
    return typeof t === 'string' ? `: ${t.slice(0, 200)}` : '';
  } catch {
    return '';
  }
}
