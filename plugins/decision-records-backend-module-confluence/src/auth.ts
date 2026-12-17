import { ConfluenceError } from './client';

/** Where Atlassian issues tokens to a service account's OAuth client. */
export const TOKEN_URL = 'https://auth.atlassian.com/oauth/token';

/** How long before a token expires it is replaced. */
const EARLY_MS = 60_000;

/** Signs requests with a token that can be renewed. */
export interface Authorizer {
  header(): Promise<string>;
  /** Forgets the token, so the next request gets a new one. */
  invalidate(): void;
}

/**
 * OAuth 2.0 client credentials for an Atlassian service account (CONF-AUTH-1). The token is kept in memory only, and
 * neither it nor the client secret is ever part of an error.
 */
export class OAuthClientCredentials implements Authorizer {
  private token?: { header: string; until: number };
  private pending?: Promise<string>;

  constructor(
    private readonly clientId: string,
    private readonly clientSecret: string,
    private readonly doFetch: typeof fetch = fetch,
    private readonly now: () => number = Date.now,
  ) {}

  async header(): Promise<string> {
    if (this.token && this.now() < this.token.until) return this.token.header;
    this.pending ??= this.request().finally(() => {
      this.pending = undefined;
    });
    return this.pending;
  }

  invalidate(): void {
    this.token = undefined;
  }

  private async request(): Promise<string> {
    const res = await this.doFetch(TOKEN_URL, {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: this.clientId,
        client_secret: this.clientSecret,
      }),
      signal: AbortSignal.timeout(30_000),
    });
    const body: any = await res.json().catch(() => undefined);
    if (!res.ok || typeof body?.access_token !== 'string') {
      throw new ConfluenceError(
        res.status,
        `Confluence sign-in failed with HTTP ${res.status}`,
      );
    }
    const header = `Bearer ${body.access_token}`;
    const seconds = Number(body.expires_in) || 3600;
    this.token = { header, until: this.now() + seconds * 1000 - EARLY_MS };
    return header;
  }
}
