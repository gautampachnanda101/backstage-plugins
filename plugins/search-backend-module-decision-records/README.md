# Search module for decision records

Adds a Backstage search collator for ADRs and RFCs. It indexes the title, the text, the status, the owner, the git activity and the text inside diagrams, so a search for "kafka" also finds a record whose diagram has a box labelled "Kafka".

> **User guide:** how to install, set up and use this plugin is in the [user guide](https://gautampachnanda101.github.io/backstage-plugins/user-guide/search/), and the other plugins are listed [there](https://gautampachnanda101.github.io/backstage-plugins/user-guide/).

This module is optional. The other decision-records packages do not depend on search.

## Install

```bash
yarn --cwd packages/backend add @gpachnanda/plugin-search-backend-module-decision-records
```

```ts title="packages/backend/src/index.ts"
backend.add(import('@backstage/plugin-search-backend'));
backend.add(
  import('@gpachnanda/plugin-search-backend-module-decision-records'),
);
```

## What it does

- Reads the ADR and RFC entities from the catalog, 500 at a time.
- Asks the decision-records backend for the health score of each record, 100 at a time, and for the text of the records that changed. A record whose content hash has not changed keeps its text from the last run, so git is not read again.
- Indexes two document types, `adr` and `rfc`. Each document carries the entity reference, so search shows a record only to people who can read it.

The run repeats every 10 minutes. Change it under `decisionRecords.search.schedule`:

```yaml
decisionRecords:
  search:
    schedule:
      frequency: { minutes: 10 }
      timeout: { minutes: 15 }
```

A new app starts indexing before the catalog has read the records, so the first run finds nothing. The module runs that first run again, up to 10 times, 30 seconds apart, until it finds records. Change this under `decisionRecords.search.retryWhenEmpty`:

```yaml
decisionRecords:
  search:
    retryWhenEmpty:
      attempts: 10 # 0 turns it off
      intervalSeconds: 30
```

## Show each record once

Backstage's catalog collator indexes every catalog entity, including the ADR and RFC entities, so each record would appear twice: once from the catalog and once from this module, which adds the status, the repository and the diagram text. Limit the catalog collator to the other kinds:

```yaml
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

Add any kinds of your own to that list.

## Using it with plugin-adr

`@backstage-community/plugin-adr` also shows results of the type `adr`, and it claims ours. In your app configuration, switch its result item off so the decision-records one shows the status, the repository and diagram matches. Do not run plugin-adr's search collator next to this one, because both index the type `adr`.

```yaml
app:
  extensions:
    - search-result-list-item:adr: false
```

The module holds no comment text, no login and no secret.
