#!/bin/sh
# Runs once when the demo starts (TST-IMG-5). Vault here is a dev server: for trying things only, never for real secrets.
set -eu

# 1. Signing. The GitHub App's private key lives in Vault's Transit engine and never leaves it. In real use you import
#    the key GitHub gave you (vault transit import, then delete the downloaded file); here a demo key is created.
# Each step can be repeated, so that `docker compose up` works on a Vault that is already set up.
vault secrets list | grep -q '^transit/' || vault secrets enable transit
vault write -f transit/keys/github-app type=rsa-2048

# 2. Least privilege. Backstage gets a token that can sign with this one key and do nothing else:
#    it cannot read or export the key, list keys, or touch any other secret.
vault policy write backstage-signer - <<'EOF'
path "transit/sign/github-app/*" {
  capabilities = ["update"]
}
EOF
vault token lookup "${SIGNER_TOKEN}" >/dev/null 2>&1 || vault token create -id="${SIGNER_TOKEN}" -policy=backstage-signer -no-default-policy -orphan -ttl=24h

# 3. Secrets. The demo's other secrets live here too, for example the webhook secret.
vault kv put -mount=secret decisions github_webhook_secret=demo-webhook-secret

echo "Vault is ready: Transit key github-app, signer token with policy backstage-signer"
