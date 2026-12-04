# Run it in Docker

> **In short:** one command builds a ready-to-run Backstage with these plugins in it and starts it with a database
> and a Vault. You get a real working demo in about ten minutes. The same image is what you would run for real:
> only the settings change.

## Before you start

You need Docker (Docker Desktop is fine) and a checkout of this repository. The first build downloads a lot, so allow
about ten minutes and a good connection.

## Try the demo

```sh
yarn docker:demo
```

When it finishes it prints an address. Open it. By default that is <http://localhost:7007>. If something already uses
that port, pick another:

```sh
DECISIONS_PORT=7100 yarn docker:demo
```

You sign in as a guest. Open **Decisions** in the sidebar. You will see:

- decisions and proposals from a made-up company called Acme, and from some public ADR and RFC projects;
- the **organisation tree** (Acme, Fintech, Payments and so on), with the numbers rolled up by team;
- the dashboard, health and adoption pages, filled in from those records.

The first read of the records takes a minute or two. The page fills in as it goes.

By default everything is sample data, so the demo needs no credentials. To see **real GitHub data**, start it with a
token. The public example repositories (Backstage, MADR and the others) are then read live, with real pull
requests, approvals and review comments, and the made-up Acme repositories stay on sample files. A page notice says
which is which:

```sh
GITHUB_TOKEN=$(gh auth token) yarn docker:demo
```

Use a read-only token, as in [Connect your real repositories](connect-github.md). Set `DECISIONS_LIVE=0` to keep
sample data even with a token.

The **Health** tab has a **Source control API usage** panel. It shows, for each host, how many calls Backstage made,
how many failed or were retried, whether GitHub told it to slow down, and how much of the rate limit is left. Without a
token it says no calls have been made yet, because sample files make none.

To stop it and clear its database:

```sh
yarn docker:down
```

### What is running

| Part      | What it is                                                      | Where            |
| --------- | --------------------------------------------------------------- | ---------------- |
| Backstage | The standard Backstage image with the plugins installed         | `localhost:7007` |
| Postgres  | The database, as Backstage uses in production                   | inside Docker    |
| Vault     | HashiCorp Vault in demo mode, holding a key and a sample secret | `localhost:8200` |

Backstage is built with the Dockerfile that Backstage itself generates. Nothing from this repository's source is
copied into it. The plugins come from a package registry, exactly as they would for you.

## Why there is a Vault

Opening a pull request needs a GitHub App, and an App proves who it is with a private key. Keeping that key in your
settings is risky. With Vault, the key stays in Vault and **Vault does the signing**. Backstage only ever asks for
a signature, so it never has the key.

The demo shows this. Backstage gets a Vault token that can sign with one key and nothing else. To see that for
yourself, with the demo running:

```sh
yarn docker:vault-check
```

It checks that Vault signed a GitHub App token that verifies, and that the same token is **refused** when it tries to
read the key, export it, or read any other secret.

The Vault in the demo is a throw-away one, for trying only. Do not put real secrets in it.

## Use it for real

The image is the same. You change the settings and the mode.

1. **Give it GitHub access.** Backstage reads GitHub with the credentials in `integrations.github`. For an
   organisation, use a GitHub App. For a personal account, use a read-only token. See
   [Connect your real repositories](connect-github.md). With a token, start the container with `GITHUB_TOKEN` set.
2. **Point it at your repositories.** Set `decisionRecords.discovery`. See the [settings reference](configure.md).
3. **Run in production mode.** Start with `DECISIONS_MODE=production`. The guest sign-in and the folder shortcuts
   of the demo stop working, as they should, so you will need a real sign-in provider. See Backstage's own
   [authentication documentation](https://backstage.io/docs/auth/).
4. **Keep your secrets in Vault.** Create a Transit key for your GitHub App and give Backstage a token that may only
   sign with it. Then set `decisionRecords.authoring.github.app.signer`, as described in the
   [settings reference](configure.md#opening-pull-requests-decisionrecordsauthoring).

Use your own database and Vault, not the ones in the demo.

## If something goes wrong

- **The port is in use.** Choose another with `DECISIONS_PORT`, as above.
- **The page is empty at first.** Wait a minute or two for the first read of the records.
- **You changed the settings but nothing changed.** Backstage reads settings when it starts. Restart it. It
  also reads your records again a short while after every start.
- **Other problems.** See [Troubleshooting](troubleshooting.md).
