import { createSign } from 'crypto';
import { NotAllowedError } from '@backstage/errors';
import type { RepoRef } from '@gautampachnanda101/plugin-decision-records-node';

/**
 * Signs the GitHub App's JWT (RS256). The key can live somewhere that never hands it out, such as Vault Transit,
 * a cloud KMS or an HSM: the App only ever sees signatures (SCM-GH-2a).
 * @public
 */
export interface JwtSigner {
  /** Signs `base64url(header).base64url(payload)` with RSASSA-PKCS1-v1_5 and SHA-256; returns base64url. */
  sign(signingInput: string): Promise<string>;
}

/** A signer that holds a PEM private key in memory. Prefer {@link vaultTransitSigner} where a vault is available. @public */
export function privateKeySigner(pem: string): JwtSigner {
  return {
    sign: async input =>
      createSign('RSA-SHA256').update(input).sign(pem).toString('base64url'),
  };
}

/** Options for {@link vaultTransitSigner}. @public */
export interface VaultTransitSignerOptions {
  /** for example `https://vault.example.com:8200` */
  address: string;
  /** a Vault token, or a function that gets one when it is needed (for example from a Vault agent) */
  token: string | (() => Promise<string>);
  /** the name of the Transit key, an RSA key holding the GitHub App's private key */
  keyName: string;
  /** where the Transit engine is mounted; defaults to `transit` */
  mount?: string;
  fetch?: typeof fetch;
}

/**
 * Signs through Vault's Transit engine: the private key never leaves Vault and is never read from Backstage's
 * configuration. Errors never carry the token.
 * @public
 */
export function vaultTransitSigner(o: VaultTransitSignerOptions): JwtSigner {
  const doFetch = o.fetch ?? fetch;
  const base = o.address.replace(/\/+$/, '');
  const mount = o.mount ?? 'transit';
  return {
    sign: async input => {
      const token = typeof o.token === 'string' ? o.token : await o.token();
      const res = await doFetch(
        `${base}/v1/${mount}/sign/${encodeURIComponent(o.keyName)}/sha2-256`,
        {
          method: 'POST',
          headers: {
            'x-vault-token': token,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            input: Buffer.from(input).toString('base64'),
            signature_algorithm: 'pkcs1v15',
          }),
        },
      );
      if (!res.ok) {
        throw new NotAllowedError(
          `Vault refused the signing request (${res.status})`,
        );
      }
      const signature = (
        (await res.json()) as { data?: { signature?: string } }
      ).data?.signature;
      const raw = signature?.match(/^vault:v\d+:(.+)$/)?.[1];
      if (!raw) throw new NotAllowedError('Vault did not return a signature');
      return Buffer.from(raw, 'base64').toString('base64url');
    },
  };
}

const b64u = (v: unknown) =>
  Buffer.from(JSON.stringify(v)).toString('base64url');

/** A JWT for the App: issued a minute in the past for clock skew, valid for ten minutes (GitHub's maximum). @public */
export async function createAppJwt(o: {
  appId: string;
  signer: JwtSigner;
  /** seconds since the epoch; for tests */
  now?: () => number;
}): Promise<string> {
  const iat = Math.floor((o.now ?? (() => Date.now() / 1000))()) - 60;
  const input = `${b64u({ alg: 'RS256', typ: 'JWT' })}.${b64u({
    iat,
    exp: iat + 600,
    iss: o.appId,
  })}`;
  return `${input}.${await o.signer.sign(input)}`;
}

/** The part of Octokit that the App needs. @public */
export type AppRequester = (bearer: string) => Promise<{
  request(route: string, params: object): Promise<{ data: any }>;
}>;

/**
 * A dedicated GitHub App that opens the pull requests (SCM-GH-2a). It is never the App that Backstage reads with
 * (ADR021). Tokens are limited to the one repository and to contents and pull requests, and are kept until a
 * minute before they expire.
 * @public
 */
export class GithubAppAuthor {
  private readonly cache = new Map<string, { token: string; until: number }>();
  private readonly now: () => number;

  constructor(
    private readonly o: {
      appId: string;
      signer: JwtSigner;
      installationId?: number;
      /** seconds since the epoch; for tests */
      now?: () => number;
    },
  ) {
    this.now = o.now ?? (() => Date.now() / 1000);
  }

  async tokenFor(repo: RepoRef, requester: AppRequester): Promise<string> {
    const key = `${repo.host}/${repo.owner}/${repo.name}`;
    const hit = this.cache.get(key);
    if (hit && hit.until > this.now()) return hit.token;

    const api = await requester(
      await createAppJwt({
        appId: this.o.appId,
        signer: this.o.signer,
        now: this.now,
      }),
    );
    const installation =
      this.o.installationId ??
      (
        await api.request('GET /repos/{owner}/{repo}/installation', {
          owner: repo.owner,
          repo: repo.name,
        })
      ).data.id;
    const { data } = await api.request(
      'POST /app/installations/{installation_id}/access_tokens',
      {
        installation_id: installation,
        repositories: [repo.name],
        permissions: { contents: 'write', pull_requests: 'write' },
      },
    );
    this.cache.set(key, {
      token: data.token,
      until: Date.parse(data.expires_at) / 1000 - 60,
    });
    return data.token;
  }
}
