import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { liveGithubConfig } from './liveConfig';

describe('liveGithubConfig', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'live-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('T-SCM-ALL-7 returns nothing, so the live test is skipped, when no repository is named', () => {
    expect(liveGithubConfig({})).toBeUndefined();
    expect(liveGithubConfig({ LIVE_GITHUB_TOKEN: 'ghp_x' })).toBeUndefined();
  });

  it('T-SCM-ALL-7 returns nothing when the repository is named but there are no credentials', () => {
    expect(liveGithubConfig({ LIVE_GITHUB_REPO: 'acme/arch' })).toBeUndefined();
  });

  it('T-SCM-ALL-7 returns nothing for a repository that is not owner/name', () => {
    expect(
      liveGithubConfig({
        LIVE_GITHUB_REPO: 'arch',
        LIVE_GITHUB_TOKEN: 'ghp_x',
      }),
    ).toBeUndefined();
  });

  it('builds a token integration for a personal account', () => {
    expect(
      liveGithubConfig({
        LIVE_GITHUB_REPO: 'me/notes',
        LIVE_GITHUB_TOKEN: 'ghp_x',
      }),
    ).toEqual({
      repo: { owner: 'me', name: 'notes' },
      integration: { host: 'github.com', token: 'ghp_x' },
      kind: 'token',
    });
  });

  it('builds a GitHub App integration for an organisation, reading the key from a file', () => {
    const key = join(dir, 'app.pem');
    writeFileSync(key, 'PEM-CONTENT');
    expect(
      liveGithubConfig({
        LIVE_GITHUB_REPO: 'acme/arch',
        LIVE_GITHUB_APP_ID: '12345',
        LIVE_GITHUB_CLIENT_ID: 'Iv1.abc',
        LIVE_GITHUB_CLIENT_SECRET: 'cs',
        LIVE_GITHUB_PRIVATE_KEY_FILE: key,
      }),
    ).toEqual({
      repo: { owner: 'acme', name: 'arch' },
      integration: {
        host: 'github.com',
        apps: [
          {
            appId: 12345,
            clientId: 'Iv1.abc',
            clientSecret: 'cs',
            privateKey: 'PEM-CONTENT',
          },
        ],
      },
      kind: 'app',
    });
  });

  it('needs every App variable, and prefers the App when a token is set as well', () => {
    expect(
      liveGithubConfig({
        LIVE_GITHUB_REPO: 'acme/arch',
        LIVE_GITHUB_APP_ID: '1',
        LIVE_GITHUB_CLIENT_ID: 'c',
      }),
    ).toBeUndefined();
    const key = join(dir, 'k.pem');
    writeFileSync(key, 'K');
    const both = liveGithubConfig({
      LIVE_GITHUB_REPO: 'acme/arch',
      LIVE_GITHUB_TOKEN: 'ghp_x',
      LIVE_GITHUB_APP_ID: '1',
      LIVE_GITHUB_CLIENT_ID: 'c',
      LIVE_GITHUB_CLIENT_SECRET: 's',
      LIVE_GITHUB_PRIVATE_KEY_FILE: key,
    });
    expect(both?.kind).toBe('app');
  });
});
