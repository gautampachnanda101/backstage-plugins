#!/usr/bin/env node
/*
 * yarn docker:vault-check (TST-IMG-6). Proves against the running demo Vault that the GitHub App's key stays in Vault:
 * the signer token makes a JWT that verifies with Vault's public key, and the same token cannot read the key or the
 * secrets. Needs `yarn docker:demo` to be running (no build needed).
 */
import { createVerify } from 'node:crypto';
import { createRequire } from 'node:module';

// The source of the signer that ships, compiled on the fly by sucrase (a Backstage CLI dependency), so no build is needed.
const require = createRequire(import.meta.url);
require('sucrase/register');
const {
  createAppJwt,
  vaultTransitSigner,
} = require('../../plugins/catalog-backend-module-decision-records/src/scm/github/appAuth.ts');

const address = `http://localhost:${process.env.VAULT_PORT ?? 8200}`;
const rootToken = process.env.VAULT_ROOT_TOKEN ?? 'demo-root-token';
const signerToken = process.env.VAULT_SIGNER_TOKEN ?? 'demo-signer-token';

const vault = (token, path) =>
  fetch(`${address}/v1/${path}`, { headers: { 'x-vault-token': token } });
let failed = false;
const check = (ok, what) => {
  console.log(`${ok ? '✓' : '✗'} ${what}`);
  if (!ok) failed = true;
};

try {
  const key = await (await vault(rootToken, 'transit/keys/github-app')).json();
  const publicKey = key.data.keys['1'].public_key;

  const jwt = await createAppJwt({
    appId: '1',
    signer: vaultTransitSigner({
      address,
      token: signerToken,
      keyName: 'github-app',
    }),
  });
  const [h, p, s] = jwt.split('.');
  check(
    createVerify('RSA-SHA256')
      .update(`${h}.${p}`)
      .verify(publicKey, Buffer.from(s, 'base64url')),
    'Vault signed the GitHub App JWT, and it verifies with the public key',
  );
  check(
    (await vault(signerToken, 'transit/keys/github-app')).status === 403,
    'the signer token cannot read the key',
  );
  check(
    (await vault(signerToken, 'transit/export/signing-key/github-app'))
      .status === 403,
    'the signer token cannot export the private key',
  );
  check(
    (await vault(signerToken, 'secret/data/decisions')).status === 403,
    'the signer token cannot read the secrets engine',
  );
  const secret = await (await vault(rootToken, 'secret/data/decisions')).json();
  check(
    Boolean(secret.data?.data?.github_webhook_secret),
    'the demo secret is stored in Vault (read here with the root token)',
  );
} catch (e) {
  console.error(`✗ ${e.message}`);
  failed = true;
}
process.exit(failed ? 1 : 0);
