import { createSign, createVerify, generateKeyPairSync } from 'crypto';
import { HttpResponse, http } from 'msw';
import { setupServer } from 'msw/node';
import {
  GithubAppAuthor,
  createAppJwt,
  privateKeySigner,
  vaultTransitSigner,
} from './appAuth';

const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
});
const pem = privateKey.export({ type: 'pkcs1', format: 'pem' }).toString();

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const verifies = (jwt: string, key = publicKey) => {
  const [h, p, s] = jwt.split('.');
  return createVerify('RSA-SHA256')
    .update(`${h}.${p}`)
    .verify(key, Buffer.from(s, 'base64url'));
};
const claims = (jwt: string) =>
  JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString());

describe('createAppJwt', () => {
  it('T-SCM-GH-9 signs an RS256 JWT for the App, valid for under ten minutes, with a little clock skew allowed', async () => {
    const jwt = await createAppJwt({
      appId: '42',
      signer: privateKeySigner(pem),
      now: () => 1_000_000,
    });
    expect(
      JSON.parse(Buffer.from(jwt.split('.')[0], 'base64url').toString()),
    ).toEqual({ alg: 'RS256', typ: 'JWT' });
    expect(claims(jwt)).toEqual({ iat: 999_940, exp: 1_000_540, iss: '42' });
    expect(verifies(jwt)).toBe(true);
  });
});

describe('vaultTransitSigner', () => {
  const vault = (seen: { token?: string | null; body?: any } = {}) =>
    http.post(
      'http://vault:8200/v1/transit/sign/github-app/sha2-256',
      async ({ request }) => {
        seen.token = request.headers.get('x-vault-token');
        seen.body = await request.json();
        const input = Buffer.from(seen.body.input, 'base64');
        const sig = createSign('RSA-SHA256').update(input).sign(privateKey);
        return HttpResponse.json({
          data: { signature: `vault:v1:${sig.toString('base64')}` },
        });
      },
    );

  it('T-SCM-GH-5 signs through Vault Transit: the key never leaves Vault and is never read from config', async () => {
    const seen: { token?: string | null; body?: any } = {};
    server.use(vault(seen));
    const signer = vaultTransitSigner({
      address: 'http://vault:8200/',
      token: 's.token',
      keyName: 'github-app',
    });
    const jwt = await createAppJwt({ appId: '7', signer });
    expect(verifies(jwt)).toBe(true);
    expect(seen.token).toBe('s.token');
    expect(seen.body.signature_algorithm).toBe('pkcs1v15');
    expect(Buffer.from(seen.body.input, 'base64').toString()).toBe(
      jwt.split('.').slice(0, 2).join('.'),
    );
  });

  it('T-SCM-GH-5 reads the token when it is needed, from a function, and supports another mount', async () => {
    server.use(
      http.post(
        'http://vault:8200/v1/kms/sign/k/sha2-256',
        async ({ request }) => {
          const sig = createSign('RSA-SHA256')
            .update(
              Buffer.from(((await request.json()) as any).input, 'base64'),
            )
            .sign(privateKey);
          return HttpResponse.json({
            data: { signature: `vault:v2:${sig.toString('base64')}` },
          });
        },
      ),
    );
    const signer = vaultTransitSigner({
      address: 'http://vault:8200',
      token: async () => 't',
      keyName: 'k',
      mount: 'kms',
    });
    expect(verifies(await createAppJwt({ appId: '1', signer }))).toBe(true);
  });

  it('T-SCM-GH-5 a Vault error never carries the token, and a malformed answer is refused', async () => {
    server.use(
      http.post('http://vault:8200/v1/transit/sign/github-app/sha2-256', () =>
        HttpResponse.json({ errors: ['permission denied'] }, { status: 403 }),
      ),
    );
    const signer = vaultTransitSigner({
      address: 'http://vault:8200',
      token: 'secret-token',
      keyName: 'github-app',
    });
    const err = (await signer.sign('a.b').catch(e => e)) as Error;
    expect(String(err.message)).toMatch(
      /Vault refused the signing request \(403\)/,
    );
    expect(String(err.message)).not.toContain('secret-token');

    server.use(
      http.post('http://vault:8200/v1/transit/sign/github-app/sha2-256', () =>
        HttpResponse.json({ data: { signature: 'not-a-vault-signature' } }),
      ),
    );
    await expect(signer.sign('a.b')).rejects.toThrow(
      /did not return a signature/,
    );
  });
});

describe('GithubAppAuthor', () => {
  const repo = {
    scm: 'github' as const,
    host: 'github.com',
    owner: 'acme',
    name: 'arch',
  };
  const octokitFor = (calls: string[]) => async (bearer: string) => ({
    request: async (route: string, params: any) => {
      calls.push(
        `${route} ${
          bearer.split('.').length === 3 ? 'jwt' : bearer
        } ${JSON.stringify(params)}`,
      );
      if (route.startsWith('GET /repos')) return { data: { id: 99 } };
      return {
        data: {
          token: `ghs_${calls.length}`,
          expires_at: new Date(2_000_000 + 3_600_000).toISOString(),
        },
      };
    },
  });

  it('T-SCM-GH-10 finds the installation for the repository and asks for a token limited to that repository and to pull requests', async () => {
    const calls: string[] = [];
    const a = new GithubAppAuthor({
      appId: '5',
      signer: privateKeySigner(pem),
      now: () => 2_000,
    });
    expect(await a.tokenFor(repo, octokitFor(calls))).toBe('ghs_2');
    expect(calls).toEqual([
      'GET /repos/{owner}/{repo}/installation jwt {"owner":"acme","repo":"arch"}',
      'POST /app/installations/{installation_id}/access_tokens jwt {"installation_id":99,"repositories":["arch"],"permissions":{"contents":"write","pull_requests":"write"}}',
    ]);
  });

  it('T-SCM-GH-10 uses a configured installation id and keeps the token until a minute before it expires', async () => {
    const calls: string[] = [];
    let now = 2_000;
    const a = new GithubAppAuthor({
      appId: '5',
      signer: privateKeySigner(pem),
      installationId: 11,
      now: () => now,
    });
    const first = await a.tokenFor(repo, octokitFor(calls));
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain('"installation_id":11');
    expect(await a.tokenFor(repo, octokitFor(calls))).toBe(first);
    expect(calls).toHaveLength(1);
    now = 2_000 + 3_600 - 59;
    await a.tokenFor(repo, octokitFor(calls));
    expect(calls).toHaveLength(2);
  });

  it("T-SCM-GH-10 the only thing it asks of the key is a signature: the JWT it sends carries exactly the signer's answer", async () => {
    const inputs: string[] = [];
    const signer = {
      sign: async (input: string) => {
        inputs.push(input);
        return 'c2ln';
      },
    };
    const sent: string[] = [];
    const a = new GithubAppAuthor({ appId: '5', signer, installationId: 1 });
    await a.tokenFor(repo, async bearer => ({
      request: async () => {
        sent.push(bearer);
        return {
          data: {
            token: 't',
            expires_at: new Date(Date.now() + 3_600_000).toISOString(),
          },
        };
      },
    }));
    expect(inputs).toHaveLength(1);
    expect(sent[0]).toBe(`${inputs[0]}.c2ln`);
  });
});
