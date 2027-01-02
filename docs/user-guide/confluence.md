# Publish to Confluence

> **In short:** these steps let Backstage copy ADRs and RFCs to Confluence Cloud as read-only pages. It is optional, and
> it does nothing until you turn it on. Git stays the source of truth.

You need the app from [Install and try it](install.md) first. The commands run from the top folder of your app.

## Step 1. Add the packages

The second package draws diagrams written as text, with a server you run. Without one, they are published as their
source.

```sh consumer-step
yarn --cwd packages/backend add @gpachnanda/plugin-decision-records-backend-module-confluence @gpachnanda/plugin-decision-records-backend-module-diagram-renderer
```

## Step 2. Switch them on in the backend

Open `packages/backend/src/index.ts`. Just above `backend.start();`, add:

```ts consumer-edit file="packages/backend/src/index.ts" before="backend.start();"
// Publishing to Confluence, and drawing diagrams for it
backend.add(
  import('@gpachnanda/plugin-decision-records-backend-module-confluence'),
);
backend.add(
  import('@gpachnanda/plugin-decision-records-backend-module-diagram-renderer'),
);
```

## Step 3. Turn it on

Publishing stays off until your configuration has a `decisionRecords.publishers.confluence` section. Follow
[Set up Confluence and configure it](https://github.com/gautampachnanda101/backstage-plugins/blob/main/plugins/decision-records-backend-module-confluence/README.md#set-up-confluence),
and see the [settings reference](configure.md) for private repositories and other choices.

## Publish from a record page

Once publishing is on, a record page shows a **Publish** panel to anyone who holds the `decisionRecords.record.publish` permission for that record. It has one button for each publisher that is switched on, such as **Publish to Confluence**. Under the button it says where the record was last published: the version and a link to the page, or "Not published yet."

After you press the button, the page says what happened in words: published (with the version), already up to date (nothing was sent), refused (with the reason), or failed. If the request itself fails, you see the error and can press the button again.

Without the permission, or with no publisher switched on, the panel is not on the page. The backend checks the permission again on every request, so hiding the panel is a courtesy and not the lock.

## Publish many at once

Open **Decisions**, then **Publish**. Choose **whole org units** (a ticked unit includes the units below it) or **single records** (find them by text and tick up to 100). The page asks you to confirm what will be sent and where, then shows how many were published, already up to date, refused or failed, with the reason for each. Only people who hold `decisionRecords.record.publish` can use it.

## When a decision is superseded

The next scheduled run puts a "superseded" banner on the page of a record that has been published and is now superseded. This also applies to publishers with `mode: manual`. The page is never deleted. A record that is removed from git is not marked.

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
