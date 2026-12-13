---
id: SPEC-07
title: Search (collator and frontend search extensions)
package: '@gpachnanda/plugin-search-backend-module-decision-records'
depends_on: [SPEC-01, SPEC-04]
adrs: [ADR003, ADR014, ADR016, ADR018]
milestone: M8
req_prefix: SRCH
---

# SPEC-07 · Search

> **Summary:** A search collator indexes ADRs and RFCs, including diagram label text, as document types
> `adr` and `rfc`. The frontend adds a result list item, decision facets and quick results in the search modal,
> as shown in mockup `Search.dc.html`.

## At a glance

|          |                                                                                                          |
| -------- | -------------------------------------------------------------------------------------------------------- |
| Package  | `@gpachnanda/plugin-search-backend-module-decision-records` (`backend-plugin-module`, pluginId `search`) |
| Owns     | `DecisionRecordCollatorFactory`, the `DecisionRecordDocument` type                                       |
| Used by  | The Backstage search backend (Lunr, PostgreSQL or Elasticsearch engines)                                 |
| Must not | Index records the requesting user cannot read (permission-filtered results), or index comment bodies     |

## 1. Document

### Interface

```ts
export interface DecisionRecordDocument extends IndexableDocument {
  // title, text, location are required by IndexableDocument
  kind: 'ADR' | 'RFC';
  entityRef: string;
  number?: number;
  status: string;
  statusLabel: string;
  statusCategory: StatusCategory;
  lifecycle: string;
  org?: string;
  orgPath: string[];
  owner?: string;
  tags: string[];
  template: string;
  linkedKinds: string[]; // kinds of decisionFor targets
  placement: 'central' | 'service'; // where the record lives; `location` is the page route
  scm?: 'github' | 'gitlab' | 'bitbucketCloud' | 'azure'; // left out when the host is not recognised
  repo: string;
  updatedAt?: string;
  health?: number;
  healthBand?: 'low' | 'medium' | 'high'; // under 50, 50 to 79, 80 and over
  discussionBand: 'none' | 'some' | 'busy'; // no comments, 1 to 5, more than 5
  updatedBand?: 'last-30-days' | 'last-90-days' | 'older';
  openPr: boolean;
  noReview: boolean;
  commentCount: number;
  reviewOverdue: boolean;
  hasDiagrams: boolean;
  diagramTypes: string[];
  diagramText: string;
  published: 'yes' | 'no'; // 'yes' when the record has a Confluence page
  authorization: { resourceRef: string }; // for permission filtering
}
```

### Rules

- **SRCH-DOC-1** MUST set `text` to the parsed `bodyText` (≤ 100 KB), and `diagramText` to the joined diagram labels.
- **SRCH-DOC-2** MUST set `location` to the frontend route of the entity page.
- **SRCH-DOC-4** MUST add the bands `healthBand`, `discussionBand` and `updatedBand`, because the search engines match exact values and cannot filter a number or a date by range. A band is left out when its number or date is unknown.
- **SRCH-DOC-3** MUST set `authorization.resourceRef` to the entity ref, so the search backend's permission filter applies the catalog read rules and AccessService decisions.

## 2. Collator

### Rules

- **SRCH-COL-1** MUST register through `searchIndexRegistryExtensionPoint` from `@backstage/plugin-search-backend-node/alpha`, one collator for each of the types `adr` and `rfc`, on a default schedule of every 10 min, first run 3 s after start, like Backstage's catalog collator, that `decisionRecords.search.schedule` overrides.
- **SRCH-COL-6** MUST repeat the first scheduled run after start-up when it indexed no documents: up to `decisionRecords.search.retryWhenEmpty.attempts` more runs (default 10; 0 turns it off), `intervalSeconds` apart (default 30), inside the same scheduled run. A fresh app indexes before the catalog holds its records (about 15 s after start), so without this its search stays empty for a whole period. Later runs are made once, so a kind with no records is not asked for them every period.
- **SRCH-COL-2** MUST read decision entities from the catalog in pages of 500, using `fields` projections.
- **SRCH-COL-3** MUST read the health score from the backend through `GET /api/decision-records/records/metadata?refs=<ref>,<ref>…` (1 to 100 refs, answered as `{ items: [{ ref, health }] }`, unknown refs left out). A second list `text=<ref>,…` (at most 100, a subset of the refs) adds `bodyText`, the parsed text of the record (SRCH-DOC-1), to those items. The collator calls it as a service with `auth.getPluginRequestToken`, in batches of 100. The git facts (open pull request, review, comments) come from the entity's `spec.activity`.
- **SRCH-COL-4** MUST re-fetch markdown only for entities whose `content-hash` changed since the last run. Unchanged bodies come from a cache keyed by hash.
- **SRCH-COL-5** Each record MUST appear once in the results. The package README MUST tell installers to limit the catalog collator (`search.collators.catalog.filter`) to kinds other than `ADR` and `RFC`, and the dev app MUST be configured that way.

### Tests

- [x] **T-SRCH-COL-1** 1,200 entities across 3 pages produce 1,200 documents (SRCH-COL-2)
- [x] **T-SRCH-COL-2** only changed bodies are fetched (SRCH-COL-4)
- [x] **T-SRCH-COL-3** every document carries `authorization` and `diagramText` (SRCH-DOC-1, SRCH-DOC-3)
- [x] **T-SRCH-COL-4** health, discussion and age fall into bands, and a band is left out when its input is unknown (SRCH-DOC-4)

## 3. Frontend search extensions

### Rules

- **SRCH-FE-1** MUST provide `SearchResultListItemBlueprint` with a predicate for `type in (adr, rfc)`. It renders:
  - title, with highlight segments from the search engine
  - type badge and status label (with its category colour and text)
  - org path and repo
  - snippet
  - a "match in <type> diagram" badge when the hit came from `diagramText`
  - a metadata line
- **SRCH-FE-2** MUST provide `SearchFilterResultTypeBlueprint` entries for `adr` and `rfc`.
- **SRCH-FE-3** MUST provide decision facets through `SearchFilterBlueprint`, grouped exactly as in the mockup:
  1. kind and status category (labels come from the lifecycles)
  2. org and owner
  3. template and tags
  4. linked entity kind
  5. source: placement, SCM, repo text
  6. dates: last-updated band, review overdue
  7. git activity: open PR, merged without review, discussion band
  8. health band
  9. diagrams: has diagrams, type, match diagram text
  10. publishing state
- **SRCH-FE-4** MUST show active-filter chips with remove buttons, and "Clear all", and "Save search" (backed by `/saved-searches`). There is no sort select: the search API (`SearchQuery`) has no sort order, so a select could not change the results. Results stay in the engine's order of relevance.
- **SRCH-FE-7** MUST keep saved searches per reader in the table `saved_searches`, behind `GET`, `POST` and `DELETE /saved-searches`: a name of 1 to 100 characters, a query of a term, result types and filters of at most 10 KB, at most 100 searches per reader, a list that shows the reader's own and the shared ones of others, and a delete that only the owner may make.
- **SRCH-FE-5** MUST rely on the `SearchResultListItemBlueprint` from SRCH-FE-1 to render decision hits in the app's search modal. `@backstage/plugin-search-react` 1.12 exports no separate modal extension, so the modal picks up the result list item automatically.
- **SRCH-FE-6** MUST meet SPEC-00 CNV-A11Y-\*: facets are accordion items, each a disclosure button with `aria-expanded` and a chevron that assistive technology skips (built from the plugin's own `DisclosureButton`, as ADR019 allows no UI library), counts sit in `aria-live`, and every target is ≥ 44 px. Backstage's search page leaves out every filter on a narrow screen (its `isMobile` mode), so the facets, chips and saved searches are not offered at 320 px; a plugin cannot change that.

### Tests

- [x] **T-SRCH-FE-1** the result item renders a highlight and a diagram-match badge, and passes axe (SRCH-FE-1, SRCH-FE-6)
- [x] **T-SRCH-FE-2** facet toggles update the query filters, and chips remove them (SRCH-FE-3, SRCH-FE-4)
- [x] **T-SRCH-FE-3** saving a search calls the API (SRCH-FE-4)
- [x] **T-SRCH-FE-8** each facet group header has a chevron that turns when it opens and that assistive technology skips, and every button is at least 44 px tall (SRCH-FE-6)

## Additional coverage tests

These tests cover MUST rules that the area test lists above do not.

- [x] **T-SRCH-COV-1** document `location` equals the entity page route (covers SRCH-DOC-2)
- [x] **T-SRCH-COV-2** collator registered for types `adr` and `rfc` with a 10-minute schedule and a 3-second first run (covers SRCH-COL-1)
- [x] **T-SRCH-RETRY-1** a start-up run that indexed nothing is run again until it finds records (covers SRCH-COL-6)
- [x] **T-SRCH-RETRY-2** it stops after the configured attempts, and 0 attempts means one run (covers SRCH-COL-6)
- [x] **T-SRCH-RETRY-3** only the first run is repeated; a later empty run is not (covers SRCH-COL-6)
- [x] **T-SRCH-RETRY-4** an aborted run stops, and the wait between runs ends at once on abort (covers SRCH-COL-6)
- [x] **T-SRCH-RETRY-5** the collator counts the documents of the latest run (covers SRCH-COL-6)
- [x] **T-SRCH-RETRY-6** by default a start-up run that found nothing is repeated 10 times, 30 s apart (covers SRCH-COL-6)
- [x] **T-SRCH-RETRY-7** the attempts and the interval come from configuration, and 0 attempts turns it off (covers SRCH-COL-6)
- [x] **T-SRCH-COV-3** backend metadata fetched in batches with a plugin request token (mock auth) (covers SRCH-COL-3)
- [x] **T-SRCH-COV-4** result-type filter offers ADR and RFC (covers SRCH-FE-2)
- [x] **T-SRCH-COV-5** a decision document renders through the result list item inside the app search modal (covers SRCH-FE-5)

- [x] **T-SRCH-COV-6** the saved-search service and routes: a reader sees their own and the shared searches of others, only the owner deletes, the name and query are validated, and at most 100 are kept per reader (covers SRCH-FE-7)
- [x] **T-SRCH-COV-7** the end-to-end search journey finds each record once (covers SRCH-COL-5)

## Done when

- [x] Every T-SRCH test passes with 100% coverage.
- [x] In the dev app, searching "kafka" returns the fixture ADRs, including a diagram-label match.
