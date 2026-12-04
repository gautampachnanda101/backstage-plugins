import { readFileSync } from 'fs';

/** What the live smoke test needs, taken from environment variables (SCM-ALL-13). */
export interface LiveGithubConfig {
  repo: { owner: string; name: string };
  /** an `integrations.github[]` entry */
  integration: Record<string, unknown>;
  kind: 'app' | 'token';
}

/**
 * Reads `LIVE_GITHUB_*` variables. Returns undefined, so that the live test is skipped, unless a repository
 * (`owner/name`) and one complete credential are given: a GitHub App for organisations, or a token for a
 * personal account. Values are never logged.
 */
export function liveGithubConfig(
  env: Record<string, string | undefined>,
): LiveGithubConfig | undefined {
  const [owner, name, extra] = (env.LIVE_GITHUB_REPO ?? '').split('/');
  if (!owner || !name || extra !== undefined) return undefined;
  const repo = { owner, name };
  const { LIVE_GITHUB_APP_ID: appId, LIVE_GITHUB_CLIENT_ID: clientId } = env;
  const { LIVE_GITHUB_CLIENT_SECRET: clientSecret } = env;
  const keyFile = env.LIVE_GITHUB_PRIVATE_KEY_FILE;
  if (appId && clientId && clientSecret && keyFile) {
    return {
      repo,
      kind: 'app',
      integration: {
        host: 'github.com',
        apps: [
          {
            appId: Number(appId),
            clientId,
            clientSecret,
            privateKey: readFileSync(keyFile, 'utf8'),
          },
        ],
      },
    };
  }
  if (env.LIVE_GITHUB_TOKEN) {
    return {
      repo,
      kind: 'token',
      integration: { host: 'github.com', token: env.LIVE_GITHUB_TOKEN },
    };
  }
  return undefined;
}
