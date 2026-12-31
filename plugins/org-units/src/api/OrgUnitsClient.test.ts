import { OrgUnitsClient, orgUnitsApiRef } from './OrgUnitsClient';

function setup(
  response: { ok?: boolean; status?: number; body?: unknown } = {},
) {
  const fetch = jest.fn(async () => ({
    ok: response.ok ?? true,
    status: response.status ?? 200,
    statusText: 'x',
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => response.body ?? {},
    text: async () => JSON.stringify(response.body ?? {}),
    clone() {
      return this;
    },
  }));
  const client = new OrgUnitsClient({
    discoveryApi: { getBaseUrl: async () => 'http://be/api/org-units' },
    fetchApi: { fetch } as never,
  });
  return { client, fetch };
}

describe('OrgUnitsClient', () => {
  it('has a stable API ref id', () => {
    expect(orgUnitsApiRef.id).toBe('plugin.org-units.service');
  });

  it('lists, creates and deletes units through the org-units backend', async () => {
    const { client, fetch } = setup({ body: { items: [{ id: 'a' }] } });
    expect(await client.list()).toEqual([{ id: 'a' }]);
    await client.create({ id: 'x', name: 'X', type: 'org' });
    await client.remove('a/b');
    const calls = fetch.mock.calls as unknown as Array<[string, RequestInit?]>;
    expect(calls[0]).toEqual(['http://be/api/org-units/units']);
    expect(calls[1][1]).toMatchObject({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'x', name: 'X', type: 'org' }),
    });
    expect(calls[2]).toEqual([
      'http://be/api/org-units/units/a%2Fb',
      { method: 'DELETE' },
    ]);
  });

  it('turns an error response into a thrown ResponseError', async () => {
    const { client } = setup({
      ok: false,
      status: 409,
      body: {
        error: { name: 'ConflictError', message: 'already exists' },
        response: { statusCode: 409 },
      },
    });
    await expect(client.list()).rejects.toThrow(/409/);
  });
});

describe('OrgUnitsClient architecture (TOPO-ORG-1)', () => {
  const answer = (over: Record<string, unknown> = {}) => ({
    ok: true,
    status: 200,
    statusText: 'x',
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => ({ items: [{ entityRef: 'component:default/shop' }] }),
    text: async () => '{}',
    clone() {
      return this;
    },
    ...over,
  });
  const make = (
    fetch: jest.Mock,
    getBaseUrl: (id: string) => Promise<string> = async id =>
      `http://be/api/${id}`,
  ) =>
    new OrgUnitsClient({
      discoveryApi: { getBaseUrl },
      fetchApi: { fetch } as never,
    });

  it('T-TOPO-ORG-1 asks the topologue backend for the workspaces that some groups own, with the user credentials', async () => {
    const fetch = jest.fn(async () => answer());
    const items = await make(fetch).architecture([
      'group:default/a',
      'group:default/b c',
    ]);
    expect(items).toEqual([{ entityRef: 'component:default/shop' }]);
    expect(fetch).toHaveBeenCalledWith(
      'http://be/api/topologue/workspaces?limit=100&owner=group%3Adefault%2Fa&owner=group%3Adefault%2Fb%20c',
    );
  });

  it('T-TOPO-ORG-1 throws when the topologue backend answers an error', async () => {
    const fetch = jest.fn(async () => answer({ ok: false, status: 404 }));
    await expect(
      make(fetch).architecture(['group:default/a']),
    ).rejects.toThrow();
  });

  it('T-TOPO-LINK-4 says whether the topologue backend answers, and never throws', async () => {
    expect(await make(jest.fn(async () => answer())).hasArchitecture()).toBe(
      true,
    );
    expect(
      await make(
        jest.fn(async () => answer({ ok: false, status: 404 })),
      ).hasArchitecture(),
    ).toBe(false);
    expect(
      await make(
        jest.fn(async () => {
          throw new Error('offline');
        }),
      ).hasArchitecture(),
    ).toBe(false);
    expect(
      await make(jest.fn(), async () => {
        throw new Error('no such plugin');
      }).hasArchitecture(),
    ).toBe(false);
  });
});
