# Confluence publisher for decision records

Publishes ADRs and RFCs from git into Confluence Cloud, so people who work in Confluence can read them. **Git stays the source of truth** (ADR004). The pages are a read-only mirror: change the decision in git and publish again. This module never deletes a page. A record that is superseded or removed gets a banner on its page.

> **User guide:** how to install, set up and use this plugin is in the [user guide](https://gautampachnanda101.github.io/backstage-plugins/user-guide/confluence/), and the other plugins are listed [there](https://gautampachnanda101.github.io/backstage-plugins/user-guide/).

This module is optional. It is off until you turn it on. It supports **Confluence Cloud**, signing in as a service account with OAuth or an API token. Confluence Data Center is not supported yet, and the backend refuses to start with `deployment: datacenter`.

## Install

```bash
yarn --cwd packages/backend add @gpachnanda/plugin-decision-records-backend-module-confluence
```

```ts title="packages/backend/src/index.ts"
backend.add(
  import('@gpachnanda/plugin-decision-records-backend-module-confluence'),
);
```

Publish from the Publish panel on a record page, from the **Publish** sub-page of Decisions (chosen records or whole org units), on a schedule, or through the backend API: see [Publish to Confluence](https://gautampachnanda101.github.io/backstage-plugins/user-guide/confluence/). Images kept in the repository are attached to the page. A diagram written as text (Mermaid, PlantUML and so on) is shown as its source until a renderer is installed.

## Set up Confluence

1. Create a service account at <https://admin.atlassian.com> that can add pages to the spaces you list below.
2. Give it one credential:
   - **OAuth 2.0** (recommended): create a client credentials credential, and keep its client id and secret. See [Atlassian's guide](https://support.atlassian.com/user-management/docs/create-oauth-2-0-credential-for-service-accounts/).
   - **API token**: create a scoped token. See [Atlassian's guide](https://support.atlassian.com/user-management/docs/manage-api-tokens-for-service-accounts/).
3. Grant these scopes: `read:space:confluence`, `read:page:confluence`, `write:page:confluence`, `read:attachment:confluence`, `write:attachment:confluence`, `read:content-details:confluence`, `read:label:confluence`, `write:label:confluence`, `write:content.restriction:confluence`, `read:group:confluence`, `read:content.permission:confluence`. They come from Atlassian's API definitions and have not been tested against a live site yet, so run the connection test and a first publish before you rely on them.
4. Find your cloud id at `https://your-site.atlassian.net/_edge/tenant_info`.
5. Keep the secret in your secret store. It reaches the app as an environment variable. It is never logged, returned or stored by Backstage.

A user's own API token, without scopes, also works: leave `cloudId` out.

## Configure

```yaml
decisionRecords:
  publishers:
    confluence:
      enabled: true
      baseUrl: https://your-site.atlassian.net/wiki
      deployment: cloud
      auth:
        cloud:
          cloudId: ${CONFLUENCE_CLOUD_ID}
          oauth:
            clientId: ${CONFLUENCE_CLIENT_ID}
            clientSecret: ${CONFLUENCE_CLIENT_SECRET}
          # or an API token instead of oauth (leave cloudId out for an unscoped token):
          # email: ${CONFLUENCE_EMAIL}
          # apiToken: ${CONFLUENCE_TOKEN}
      allowedSpaces: [ARCH, PAY] # records can only go to these spaces
      defaultSpace: ARCH
      mode: manual # or auto, with a schedule
      schedule:
        frequency: { hours: 1 }
        timeout: { minutes: 10 }
```

Every setting is checked when the backend starts, and an error names the setting but never shows its value. The full list, with defaults, is in `config.d.ts` and in the [configuration guide](../../docs/user-guide/configure.md).

## Several instances

One organisation can publish to more than one Confluence site. Add another entry under `publishers` with its own id and `type: confluence`, and list the org units it serves:

```yaml
decisionRecords:
  publishers:
    confluence: # no `units`, so it takes every record that no other instance lists
      enabled: true
      # ...site, credentials and spaces as above
    confluence-eu:
      type: confluence
      units: [payments] # these units and the ones below them, and only here
      enabled: true
      baseUrl: https://acme-eu.atlassian.net/wiki
      auth:
        cloud:
          email: svc-decisions@acme.io
          apiToken: ${CONFLUENCE_EU_TOKEN}
      allowedSpaces: [PAY]
      defaultSpace: PAY
```

- A record goes to the instance that lists its org unit, or the nearest unit above it.
- A listed unit's records never go to another instance, even while its own instance is switched off.
- A record in no listed unit goes to the instances with no `units` list. If every instance has a list, it is not published.
- Settings are not shared between instances: give each one all of its own.
- To publish by hand, use the instance's id: `POST /publish/confluence-eu`.

## Try it without an account

On a checkout of this repository, everything runs on your machine:

```sh
docker compose -f docker/kroki/compose.yaml up -d   # draws the diagrams
yarn demo:confluence                                # a stand-in Confluence on http://localhost:8099
yarn backstage-cli repo start --config "$PWD/app-config.yaml" --config "$PWD/app-config.confluence-local.yaml"
```

Publish a record, then open <http://localhost:8099/wiki/preview>. The preview shows what arrived; it is not how
Confluence draws a page. Backstage itself draws Mermaid diagrams in a record, and shows PlantUML and Graphviz as text.

## What it does

- **Where a page goes.** Each record becomes a page under a tree built from `pageTree` (by default organisation, sub-organisation, team, and the repository when it belongs to one service), below the space's home page or the `parentPageId` you give. A title that is already taken gets the repository added to it.
- **What a page holds.** A table of status, owner, deciders, date and links, a banner that says git is the source, a table of contents and the text of the record. Only safe elements are written: raw HTML is escaped, and links are limited to `http`, `https` and `mailto`. A diagram is attached as an image, with the source in a code block as a fallback.
- **Labels and properties.** Each page gets the labels in `labels` and the record's tags, and a page property `decision-records` that holds the content hash and the git commit.
- **When it publishes.** Manually, from the publish API, or on a schedule for the organisation units whose `mode` is `auto`. A record that has not changed makes no call to Confluence.
- **Where to.** One request can publish one or many organisation units to one or many spaces. The person publishing may choose a space, but only from `allowedSpaces`.
- **Edits made in Confluence.** If someone edits a page, the next publish notices (a different version than the one published). `onDrift: overwrite-and-audit` replaces the edit and records it, `stop` leaves the page and reports `DRIFT_DETECTED`. `lockEdits: true` makes the page editable only by the service account.
- **Private records.** Off by default. With `privateRepos.publish: true` each page is restricted to the groups you name (or, with `access: space`, left to the space's permissions). The page is restricted before its text is written, and the restriction is checked again before every update.
- **Rate limits.** Confluence answers too many calls with HTTP 429. The module waits for the time in `Retry-After` (2, 4, 8 seconds when there is none, never more than 60) and tries again, up to 3 times. It keeps calls few and publishes at most `concurrency` records at a time.

## Test it

`testConnection()` checks the account, that every allowed space exists, that the account may add pages, and warns when it may also delete them. It creates nothing.

The tests run against a local stub of the Confluence API (`ConfluenceStub`), so they need no network and no account.
