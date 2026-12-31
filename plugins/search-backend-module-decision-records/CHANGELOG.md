# @gpachnanda/plugin-search-backend-module-decision-records

## 0.2.3

### Patch Changes

- 333203b: Point each package's page on npm at the user guide: a link at the top of the readme.
- Updated dependencies [333203b]
  - @gpachnanda/plugin-decision-records-common@0.4.1

## 0.2.2

### Patch Changes

- Updated dependencies [b24c3d0]
- Updated dependencies [b24c3d0]
  - @gpachnanda/plugin-decision-records-common@0.4.0

## 0.2.1

### Patch Changes

- Updated dependencies [af12668]
- Updated dependencies [b88f634]
- Updated dependencies [f09b353]
  - @gpachnanda/plugin-decision-records-common@0.3.0

## 0.2.0

### Minor Changes

- 02aeb22: A new app no longer has empty search for a whole period. The first run after start-up is repeated, up to 10 times and 30 seconds apart, until it finds records (`decisionRecords.search.retryWhenEmpty.attempts` and `intervalSeconds`; 0 attempts turns it off). The default schedule is now every 10 minutes, like Backstage's catalog collator, instead of every 30.

## 0.1.0

### Minor Changes

- 6c0d3cf: New search module: ADRs and RFCs, including the text inside their diagrams, are indexed for Backstage search every 30 minutes (`decisionRecords.search.schedule`). The backend gains `GET /records/metadata`, which answers the health score of up to 100 records in one call, and the parsed text of the ones listed in `text`.

### Patch Changes

- ca399f9: Search gains decision facets in ten groups (kind and status, organisation and owner, template and tags, what it is linked to, source, dates, git activity, health, diagrams and publishing), chips for the active filters with a remove button each, "Clear all", and the number of results in a live region. Documents carry health, discussion and last-updated bands so they can be filtered. There is no sort select, because the search API has no sort order.
