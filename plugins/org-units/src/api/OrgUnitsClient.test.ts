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
