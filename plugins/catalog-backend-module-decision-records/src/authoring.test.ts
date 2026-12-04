import { generateKeyPairSync } from 'crypto';
import { ConfigReader } from '@backstage/config';
import { InputError } from '@backstage/errors';
import { HttpResponse, http } from 'msw';
import { setupServer } from 'msw/node';
import { createAuthoringProviders, readAuthoringApp } from './authoring';

const pem = generateKeyPairSync('rsa', { modulusLength: 2048 })
  .privateKey.export({ type: 'pkcs1', format: 'pem' })
  .toString();
const cfg = (decisionRecords: Record<string, unknown>) =>
  new ConfigReader({
    integrations: { github: [{ host: 'github.com' }] },
    decisionRecords: {
      privacy: { identitySalt: 'unit-test-salt' },
      ...decisionRecords,
    },
  } as ConstructorParameters<typeof ConfigReader>[0]);
const app = (a: Record<string, unknown>) =>
  cfg({ authoring: { github: { app: a } } });

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe('readAuthoringApp', () => {
  it("T-SCM-GH-12 no authoring App is configured: undefined, and pull requests then need the user's own token", () => {
    expect(readAuthoringApp(cfg({}))).toBeUndefined();
  });

  it("T-SCM-GH-12 reads the App's private key from config or from a file", () => {
    expect(readAuthoringApp(app({ appId: 5, privateKey: pem }))).toBeDefined();
    const read = jest.fn(() => pem);
    expect(
      readAuthoringApp(
        app({
          appId: '5',
          installationId: 3,
          privateKeyFile: '/run/secrets/key.pem',
        }),
        read,
      ),
    ).toBeDefined();
    expect(read).toHaveBeenCalledWith('/run/secrets/key.pem', 'utf8');
  });

  it('T-SCM-GH-12 an App without an appId is refused, naming the setting', () => {
    expect(() => readAuthoringApp(app({ privateKey: pem }))).toThrow(
      /decisionRecords\.authoring\.github\.app\.appId is required/,
    );
  });

  it('T-SCM-GH-5 with a Vault signer the key is not in the configuration, and is never read', async () => {
    server.use(
      http.post(
        'http://vault:8200/v1/transit/sign/github-app/sha2-256',
        ({ request }) => {
          expect(request.headers.get('x-vault-token')).toBe('s.signer-token');
          return HttpResponse.json({ data: { signature: 'vault:v1:c2ln' } });
        },
      ),
    );
    const read = jest.fn();
    const author = readAuthoringApp(
      app({
        appId: 9,
        installationId: 1,
        signer: {
          type: 'vault-transit',
          address: 'http://vault:8200',
          keyName: 'github-app',
          token: 's.signer-token',
        },
      }),
      read,
    )!;
    expect(read).not.toHaveBeenCalled();
    const sent: string[] = [];
    await author.tokenFor(
      { scm: 'github', host: 'github.com', owner: 'a', name: 'b' },
      async bearer => ({
        request: async () => {
          sent.push(bearer);
          return {
            data: {
              token: 't',
              expires_at: new Date(Date.now() + 3_600_000).toISOString(),
            },
          };
        },
      }),
    );
    expect(sent[0].endsWith('.c2ln')).toBe(true);
  });

  it.each([
    [
      'no key source',
      { appId: 1 },
      /exactly one of privateKey, privateKeyFile or signer/,
    ],
    [
      'two key sources',
      { appId: 1, privateKey: pem, privateKeyFile: '/x' },
      /exactly one of privateKey, privateKeyFile or signer/,
    ],
    [
      'an unknown signer type',
      { appId: 1, signer: { type: 'kms' } },
      /signer.type must be "vault-transit"/,
    ],
    [
      'a Vault signer without a key name',
      {
        appId: 1,
        signer: { type: 'vault-transit', address: 'http://v', token: 't' },
      },
      /keyName/,
    ],
  ])(
    'T-SCM-GH-12 refuses %s, naming the setting and never a secret',
    (_n, a, message) => {
      const err = (() => {
        try {
          readAuthoringApp(app(a));
        } catch (e) {
          return e as Error;
        }
        return undefined;
      })();
      expect(err).toBeInstanceOf(InputError);
      expect(err!.message).toMatch(message);
      expect(err!.message).not.toContain('BEGIN');
    },
  );
});

describe('createAuthoringProviders', () => {
  it('T-SCM-GH-13 offers the GitHub provider, and the local one first in development so that demo pull requests go to disk', () => {
    const dev = createAuthoringProviders({
      config: cfg({
        dev: {
          localRepos: {
            enabled: true,
            root: '/data/repos',
            outDir: '/tmp/prs',
            hostAlias: 'github.com',
          },
        },
      }),
      env: 'development',
      cwd: '/app',
    });
    expect(dev.map(p => p.constructor.name)).toEqual([
      'LocalScmProvider',
      'GithubScmProvider',
    ]);
  });

  it('T-SCM-GH-13 never offers the local provider in production', () => {
    const prod = createAuthoringProviders({
      config: cfg({
        dev: {
          localRepos: {
            enabled: true,
            root: '/data/repos',
            outDir: '/tmp/prs',
          },
        },
      }),
      env: 'production',
      cwd: '/app',
    });
    expect(prod.map(p => p.constructor.name)).toEqual(['GithubScmProvider']);
  });

  it('T-SCM-GH-13 hands the authoring App to the GitHub provider', () => {
    const [github] = createAuthoringProviders({
      config: app({ appId: 1, privateKey: pem }),
      env: 'production',
      cwd: '/app',
    });
    expect((github as any).opts.authoring).toBeDefined();
  });
});
