# Run it in Docker

> **In short:** one command builds a ready-to-run Backstage with these plugins in it and starts it with a database
> and a Vault. You get a real working demo in about ten minutes. The same image is what you would run for real:
> only the settings change.

## Just run the published image

Each npm release also publishes a demo image, with sample records and search already in it. You need only Docker:

```sh
docker run --rm -p 7007:7007 -p 127.0.0.1:8099:8099 gautampachnanda/decision-records-demo
```

Open <http://localhost:7007> and choose **Enter** as guest. The same image is at
`ghcr.io/gautampachnanda101/decision-records-demo`. Tags are the version of `@gpachnanda/plugin-decision-records` and
`latest`; it runs on Intel and Arm.

**What is in the image.** The decision records plugins, the organisation tree, search, Tech Insights, the Confluence
publisher, the cryptography (CBOM) plugin and the architecture plugin (Topologue), each with sample data. The
architecture plugin includes its Tech Insights facts and checks and its search of workspaces and elements. The
[architecture pictures](architecture.md) are on the **Architecture** page and on the tab of `payments-api`,
`ledger-service` and `checkout-web`. Some boxes in them have a catalog page and some say they are in the diagram only.

**Publish a record.** Search for a record, open it and choose **Publish to Confluence**. The demo has no Confluence account: it publishes
to a stand-in inside the container, and <http://localhost:8099/wiki/preview> shows what arrived. That preview is not how
Confluence draws a page. To publish many at once, open **Decisions**, then **Publish**, and tick org units or records. A superseded record's page, such as the one for event sourcing, gets a banner within a minute of being published.

**Wait a minute before you search.** Search is Backstage's own search. It builds its first index after the app starts, once the catalog has filled, so for the first minute or so the search page can show "Error encountered while fetching search results" for ADRs and RFCs. Wait a moment and search again; it does not come back.

It keeps everything in memory, so stopping it forgets what you did. It runs wherever Docker runs Linux containers:
Linux, macOS (Intel and Apple silicon) and Windows with Docker Desktop. The commands on this page are single lines with
no shell quoting, so they work the same in Bash, PowerShell and `cmd`. Settings go in a small text file that you hand to
Docker with `--env-file`, so you never have to quote JSON on a command line.

To serve it on another address, or to read the public example repositories live instead of from sample files, make a
file called `demo.env` with the lines you need:

```text
APP_CONFIG_app_baseUrl="http://myhost:7007"
APP_CONFIG_backend_baseUrl="http://myhost:7007"
GITHUB_TOKEN=your-github-token
```

Then run:

```sh
docker run --rm -p 7007:7007 -p 127.0.0.1:8099:8099 --env-file demo.env gautampachnanda/decision-records-demo
```

The image holds no token of ours.

## Show it off from a checkout

If you have this repository checked out and `make`, one command runs the published image and waits until it works:

```sh
make show
```

It pulls the newest image, starts it, runs the checks (search included), then prints the address and where to click. You
can set `DECISIONS_PORT` for another port, `DEMO_TAG` for a version and `NO_EXAMPLES=1` to start without the examples.
`make show` always pulls the newest image first, and starts again if the demo is already running. Fetch the newest image
without starting it with `make show-update`, stop it with `make show-down`, or follow its log with `make show-logs`. Without `make`, use the `docker run` above.

## Turn the examples off

The demo shows example records from many projects (Backstage, MADR, React, Rust, Node.js, Kotlin, Go and a made-up
company, Acme) so that you can see the plugins read different layouts. They are settings, not code, so you can switch
them off. Make a file called `no-examples.env` with these two lines:

```text
APP_CONFIG_decisionRecords_discovery_repos=[]
APP_CONFIG_catalog_locations=[]
```

and start the demo with it:

```sh
docker run --rm -p 7007:7007 -p 127.0.0.1:8099:8099 --env-file no-examples.env gautampachnanda/decision-records-demo
```

To keep only some, give the list you want instead of `[]`. For example, a file called `only-go.env` with one line, to
keep only the Go proposals (they are read from the copy inside the image):

```text
APP_CONFIG_decisionRecords_discovery_repos=[{"url":"https://github.com/golang/proposal","ref":"master","config":{"org":"group:default/oss","owner":"group:default/oss","records":[{"id":"go","kind":"RFC","path":"design/*.md"}]}}]
```

The page [Use real repositories](real-repositories.md) explains these settings.

The rest of this page builds your own image from a checkout, with a database and a Vault.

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
