# Add search

> **In short:** these steps let people find ADRs and RFCs in Backstage search, including words inside their diagrams.
> It is optional. The Docker demo does not need it.

You need the app from [Install and try it](install.md) first. The commands run from the top folder of your app.

## Step 1. Add the package

```sh consumer-step
yarn --cwd packages/backend add @gpachnanda/plugin-search-backend-module-decision-records
```

## Step 2. Switch it on in the backend

A new Backstage app already has the search backend. Open `packages/backend/src/index.ts`. Just above
`backend.start();`, add:

```ts consumer-edit file="packages/backend/src/index.ts" before="backend.start();"
// Search for decision records
backend.add(
  import('@gpachnanda/plugin-search-backend-module-decision-records'),
);
```

## Step 3. Show each record once

Backstage's catalog collator also indexes the ADR and RFC entities, so each record would appear twice. Limit it to
the other kinds. Add this to the end of `app-config.yaml`, and add any kinds of your own to the list:

```yaml consumer-edit file="app-config.yaml" append
search:
  collators:
    catalog:
      filter:
        kind:
          [
            Component,
            API,
            System,
            Domain,
            Resource,
            Group,
            User,
            Location,
            Template,
          ]
```

## Check that it works

Start the app and open the search page. A search for a word in a record's title finds it once. The records are added to
the index about a minute after the backend starts (the first run waits for the catalog to fill), then every 10 minutes (see
[Configure](configure.md#how-often-to-index-for-search-decisionrecordssearchschedule)).

**An error right after the start is normal.** Search is Backstage's own search. It builds its first index after the app starts, once the catalog has filled. Until then the search page can show "Error encountered while fetching search results" for ADRs and RFCs (Backstage answers that no index exists yet). Wait a moment and search again. A larger catalog takes longer; the module tries again every 30 seconds until it finds records (see [Configure](configure.md#how-often-to-index-for-search-decisionrecordssearchschedule)).
