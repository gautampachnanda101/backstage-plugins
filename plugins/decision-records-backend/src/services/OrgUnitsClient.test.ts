import { OrgUnitsClient } from './OrgUnitsClient';

function build(
  respond: () => Promise<{
    ok: boolean;
    status: number;
    json(): Promise<unknown>;
  }>,
  now = { t: 0 },
) {
  const fetch = jest.fn(respond);
  const logger = { warn: jest.fn() };
  const client = new OrgUnitsClient({
    baseUrl: async () => 'http://be/api/org-units',
    token: async () => 'tok',
    fetch,
    logger,
    now: () => now.t,
    ttlMs: 1000,
  });
  return { client, fetch, logger, now };
}
const ok = (items: unknown) => async () => ({
  ok: true,
  status: 200,
  json: async () => ({ items }),
});

describe('OrgUnitsClient', () => {
  it('T-BE-ORGC-1 reads the tree with a service token and reuses it for the cache window', async () => {
    const { client, fetch, now } = build(
      ok([{ id: 'a', name: 'A', type: 'org' }]),
    );
    expect(await client.list()).toEqual([{ id: 'a', name: 'A', type: 'org' }]);
    expect(fetch).toHaveBeenCalledWith(
      'http://be/api/org-units/internal/units',
      {
        headers: { Authorization: 'Bearer tok' },
      },
    );
    await client.list();
    expect(fetch).toHaveBeenCalledTimes(1);
    now.t = 1500;
    await client.list();
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(await client.exists('a')).toBe(true);
    expect(await client.exists('b')).toBe(false);
  });

  it('T-BE-ORGC-2 shows an empty tree, and says why, when the org-units plugin is missing or answers badly', async () => {
    const missing = build(async () => ({
      ok: false,
      status: 404,
      json: async () => ({}),
    }));
    expect(await missing.client.list()).toEqual([]);
    expect(missing.logger.warn).toHaveBeenCalledWith(
      expect.stringMatching(/HTTP 404/),
    );
    const bad = build(async () => ({
      ok: true,
      status: 200,
      json: async () => ({}),
    }));
    expect(await bad.client.list()).toEqual([]);
    expect(bad.logger.warn).toHaveBeenCalledWith(
      expect.stringMatching(/malformed/),
    );
    const down = build(async () => {
      throw new Error('ECONNREFUSED');
    });
    expect(await down.client.list()).toEqual([]);
    expect(down.logger.warn).toHaveBeenCalledWith(
      expect.stringMatching(/ECONNREFUSED/),
    );
  });

  it('uses the default cache window and clock when none are given', async () => {
    const fetch = jest.fn(ok([]));
    const client = new OrgUnitsClient({
      baseUrl: async () => 'u',
      token: async () => 't',
      fetch,
      logger: { warn: jest.fn() },
    });
    await client.list();
    await client.list();
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
