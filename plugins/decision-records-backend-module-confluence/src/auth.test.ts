import { OAuthClientCredentials, TOKEN_URL } from './auth';

const answer = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

describe('OAuthClientCredentials', () => {
  it('T-CONF-AUTH-1 exchanges the client id and secret for a Bearer token, as a form', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const auth = new OAuthClientCredentials('id', 's&cret', (async (
      url: string,
      init: RequestInit,
    ) => {
      calls.push({ url, init });
      return answer({ access_token: 'T1', expires_in: 3600 });
    }) as never);
    expect(await auth.header()).toBe('Bearer T1');
    expect(calls[0].url).toBe(TOKEN_URL);
    expect(calls[0].init.method).toBe('POST');
    expect(String(calls[0].init.body)).toBe(
      'grant_type=client_credentials&client_id=id&client_secret=s%26cret',
    );
  });

  it('T-CONF-AUTH-2 keeps the token until a minute before it expires, and asks once for calls made together', async () => {
    let now = 0;
    let issued = 0;
    const auth = new OAuthClientCredentials(
      'id',
      'secret',
      (async () =>
        answer({ access_token: `T${++issued}`, expires_in: 3600 })) as never,
      () => now,
    );
    expect(await Promise.all([auth.header(), auth.header()])).toEqual([
      'Bearer T1',
      'Bearer T1',
    ]);
    now = 3_539_000;
    expect(await auth.header()).toBe('Bearer T1');
    now = 3_540_000;
    expect(await auth.header()).toBe('Bearer T2');
    auth.invalidate();
    expect(await auth.header()).toBe('Bearer T3');
  });

  it('T-CONF-AUTH-3 a refused or unusable answer fails with the status and no credential, and is tried again next time', async () => {
    const answers = [
      answer({ error_description: 'secret is wrong' }, 401),
      answer({}),
      new Response('not json', { status: 200 }),
      answer({ access_token: 'T1' }),
    ];
    const auth = new OAuthClientCredentials(
      'client-id',
      'client-secret',
      (async () => answers.shift()) as never,
    );
    await expect(auth.header()).rejects.toMatchObject({
      status: 401,
      message: 'Confluence sign-in failed with HTTP 401',
    });
    await expect(auth.header()).rejects.toThrow('HTTP 200');
    await expect(auth.header()).rejects.toThrow('HTTP 200');
    expect(await auth.header()).toBe('Bearer T1');
  });
});
