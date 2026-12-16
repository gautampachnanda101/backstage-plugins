# Confluence publisher for decision records

Publishes ADRs and RFCs from git into Confluence Cloud, so people who work in Confluence can read them. **Git stays the source of truth** (ADR004). The pages are a read-only mirror: change the decision in git and publish again. This module never deletes a page. A record that is superseded or removed gets a banner on its page.

This module is optional. It is off until you turn it on. It supports **Confluence Cloud** with an API token. Confluence Data Center is not supported yet, and the backend refuses to start with `deployment: datacenter`.

## Install

```bash
yarn --cwd packages/backend add @gpachnanda/plugin-decision-records-backend-module-confluence
```

```ts title="packages/backend/src/index.ts"
backend.add(
  import('@gpachnanda/plugin-decision-records-backend-module-confluence'),
);
```

Publishing is asked for through the backend API: see the [configuration guide](../../docs/user-guide/configure.md). There is no button in the app yet. Images kept in the repository are attached to the page. A diagram written as text (Mermaid, PlantUML and so on) is shown as its source until a renderer is installed.

## Set up Confluence

1. Create a service account (or a dedicated user) that can add pages to the spaces you list below.
2. Create an API token for it at <https://id.atlassian.com/manage-profile/security/api-tokens>.
3. Keep the email and the token in your secret store. They reach the app as environment variables. They are never logged, returned or stored by Backstage.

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
          email: ${CONFLUENCE_EMAIL}
          apiToken: ${CONFLUENCE_TOKEN}
      allowedSpaces: [ARCH, PAY] # records can only go to these spaces
      defaultSpace: ARCH
      mode: manual # or auto, with a schedule
      schedule:
        frequency: { hours: 1 }
        timeout: { minutes: 10 }
```

Every setting is checked when the backend starts, and an error names the setting but never shows its value. The full list, with defaults, is in `config.d.ts` and in the [configuration guide](../../docs/user-guide/configure.md).

## What it does

- **Where a page goes.** Each record becomes a page under a tree built from `pageTree` (by default organisation, sub-organisation, team, and the repository when it belongs to one service), below the space's home page or the `parentPageId` you give. A title that is already taken gets the repository added to it.
- **What a page holds.** A table of status, owner, deciders, date and links, a banner that says git is the source, a table of contents and the text of the record. Only safe elements are written: raw HTML is escaped, and links are limited to `http`, `https` and `mailto`. A diagram is attached as an image, with the source in a code block as a fallback.
- **Labels and properties.** Each page gets the labels in `labels` and the record's tags, and a page property `decision-records` that holds the content hash and the git commit.
- **When it publishes.** Manually, from the publish API, or on a schedule for the organisation units whose `mode` is `auto`. A record that has not changed makes no call to Confluence.
- **Where to.** One request can publish one or many organisation units to one or many spaces. The person publishing may choose a space, but only from `allowedSpaces`.
- **Edits made in Confluence.** If someone edits a page, the next publish notices (a different version than the one published). `onDrift: overwrite-and-audit` replaces the edit and records it, `stop` leaves the page and reports `DRIFT_DETECTED`. `lockEdits: true` makes the page editable only by the service account.
- **Private records.** A private record is published only when the target sets `allowPrivate` and names the groups that may read it. The page is restricted before its text is written, and the restriction is checked again before every update.
- **Rate limits.** Confluence answers too many calls with HTTP 429. The module waits for the time in `Retry-After` (2, 4, 8 seconds when there is none, never more than 60) and tries again, up to 3 times. It keeps calls few and publishes at most `concurrency` records at a time.

## Test it

`testConnection()` checks the account, that every allowed space exists, that the account may add pages, and warns when it may also delete them. It creates nothing.

The tests run against a local stub of the Confluence API (`ConfluenceStub`), so they need no network and no account.
