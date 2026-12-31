---
id: SPEC-03
title: Catalog module (discovery, scanning, entities, relations, orgs)
package: '@gpachnanda/plugin-catalog-backend-module-decision-records'
depends_on: [SPEC-01, SPEC-02, SPEC-05]
adrs: [ADR003, ADR005, ADR006, ADR013, ADR018]
milestone: M3
req_prefix: CAT
---

# SPEC-03 · Catalog module

> **Summary:** This module finds every repo that could contain decision records, scans them incrementally,
> turns records into `ADR` and `RFC` catalog entities, emits relations, de-duplicates mirrored records,
> and publishes UI-managed org units as `Group` entities.

## At a glance

|          |                                                                                                                  |
| -------- | ---------------------------------------------------------------------------------------------------------------- |
| Package  | `@gpachnanda/plugin-catalog-backend-module-decision-records` (`backend-plugin-module`, pluginId `catalog`)       |
| Owns     | `DecisionRecordEntityProvider`, `DecisionRecordProcessor`, `OrgEntityProvider`, the four SCM providers (SPEC-05) |
| Used by  | The Backstage catalog backend                                                                                    |
| Must not | Fail entity ingestion because of a broken link or unknown status, or call SCM APIs except through `ScmProvider`  |

```text
src/
  module.ts
  provider/  DecisionRecordEntityProvider.ts, discoverRepos.ts, scanRepo.ts, toEntity.ts, mirrors.ts, queue.ts
  processor/ DecisionRecordProcessor.ts
  org/       OrgEntityProvider.ts
  events/    onRepoEvent.ts
  scm/       github/, gitlab/, bitbucket/, azure/   (SPEC-05)
```

## 1. Module wiring

### Interface

```ts
export const catalogModuleDecisionRecords = createBackendModule({
  pluginId: 'catalog',
  moduleId: 'decision-records',
  register(env) {
    env.registerExtensionPoint(
      decisionScmExtensionPoint /* collects extra providers */,
    );
    env.registerInit({
      deps: {
        catalog: catalogProcessingExtensionPoint, // from '@backstage/plugin-catalog-node'
        catalogApi: catalogServiceRef,
        store: decisionRecordsStoreServiceRef,
        config: coreServices.rootConfig,
        logger: coreServices.logger,
        scheduler: coreServices.scheduler,
        urlReader: coreServices.urlReader,
        auth: coreServices.auth,
        events: eventsServiceRef /* optional */,
      },
      async init(deps) {
        /* register providers + processor */
      },
    });
  },
});
```

### Rules

- **CAT-MOD-1** MUST register `DecisionRecordEntityProvider`, `OrgEntityProvider` and `DecisionRecordProcessor`.
- **CAT-MOD-2** MUST register the four built-in SCM providers, plus any providers added through `decisionScmExtensionPoint`.
- **CAT-MOD-3** MUST still work without the events service. Webhook-driven delta scans are then disabled and a single info log is written.
- **CAT-MOD-4** MUST verify every import name against the installed `.d.ts` before use.

## 2. Discovery

### Rules

- **CAT-DISC-1** MUST yield each repo at most once, keyed by `repoKey`.
- **CAT-DISC-2** MUST consult these sources in this order:
  1. explicit repos: `decisionRecords.discovery.repos[]`
  2. catalog entities that have `backstage.io/source-location`
  3. catalog entities that have `backstage.io/adr-location` (legacy plugin-adr)
  4. org-wide discovery targets
- **CAT-DISC-3** MUST, for source 2, query only kinds `Component`, `System`, `API`, `Resource` and `Location`, with `fields: ['kind','metadata.namespace','metadata.name','metadata.annotations']`, paging 500 at a time.
- **CAT-DISC-4** MUST, for source 3, add a scope with kind ADR at the annotated directory, resolved relative to the entity's source location, and MUST make the records of that scope decisions for the entity that carries the annotation, as if each named it in `decision-for`, so they show on its Decisions tab without further work. A record's own `decision-for` adds to this. A repository that is also listed in `discovery.repos` keeps that entry's settings alone (CAT-DISC-1).
- **CAT-DISC-5** MUST skip repos that match `decisionRecords.discovery.exclude[]` (globs on `repoKey`), and repos the provider reports as archived.
- **CAT-DISC-6** MUST skip, with a debug log, any URL whose host has no registered provider.
- **CAT-DISC-7** MUST report whether the listing was complete. When a listing of an organisation target fails, discovery MUST still return what the other sources found, marked `complete: false`. A refresh MUST NOT remove the entities of a repository that is missing from an incomplete listing, and MUST keep its scan head; the next complete listing removes it for real. A discovery that throws as a whole already changes nothing.

### Tests

- [ ] **T-CAT-DISC-1** the same repo from three sources is yielded once (CAT-DISC-1, CAT-DISC-2)
- [ ] **T-CAT-DISC-2** catalog paging across 2 pages, with the projection asserted (CAT-DISC-3)
- [ ] **T-CAT-DISC-3** a legacy annotation creates an ADR scope (CAT-DISC-4)
- [x] **T-CAT-DISC-8** the records of a legacy `adr-location` are decisions for the entity that names it, and nothing is linked when the entity is unknown (CAT-DISC-4)
- [ ] **T-CAT-DISC-4** excluded, archived and unsupported repos are skipped (CAT-DISC-5, CAT-DISC-6)
- [ ] **T-CAT-DISC-7** a failing target makes the result incomplete while the other sources still count; an incomplete listing keeps the entities and scan head of the repositories it lacks, and a complete one removes them (CAT-DISC-7)

## 3. Scheduling and queue

### Rules

- **CAT-SCHED-1** MUST schedule the full scan with id `decision-records-full-scan`, default frequency 30 min, timeout 25 min, initial delay 15 s, `scope: 'global'`.
- **CAT-SCHED-1a** MUST also start a full scan shortly after every start (20 s), through the scheduler's `triggerTask`, even when the scheduler remembers a recent run: Backstage keeps the time of the next run in the database, so without this a restart or a changed configuration would wait up to a full cycle. It retries while the task does not exist yet, does nothing when the task is already running, and logs any other failure without stopping the backend. Unchanged repositories are skipped (ADR011), so the extra scan is cheap.
- **CAT-SCHED-2** MUST run a full scan over repos through `p-limit(decisionRecords.discovery.concurrency ?? 8)`.
- **CAT-SCHED-3** MUST process delta scans through an in-memory queue that de-duplicates by `repoKey`, with at most 2 in flight.
- **CAT-USAGE-1** MUST send the providers' API usage (SCM-ALL-14) to the decision-records backend (`POST /internal/scm-usage`, with a service token) after each scan and each organisation refresh, and at most once every 10 seconds. A failure to send is logged at debug level and never fails a scan.

### Tests

- [ ] **T-CAT-SCHED-1** the task is registered with the exact options (CAT-SCHED-1)
- [ ] **T-CAT-SCHED-3** after the delay the full-scan task is triggered once; a task that does not exist yet is retried, one that is running is left alone, any other failure is logged, and the retries are bounded (CAT-SCHED-1a)
- [ ] **T-CAT-USAGE-1** after a scan the usage of every provider that has any is posted with a service token; a second scan within 10 seconds posts nothing; a failing backend does not fail the scan (CAT-USAGE-1)
- [ ] **T-CAT-SCHED-2** three enqueues of the same repo produce one scan, and the concurrency cap holds (CAT-SCHED-2, CAT-SCHED-3)

## 4. Scanning one repo

### Purpose

Turn one repo into a set of entities, cheaply, and skip work whenever nothing has changed.

### Rules

- **CAT-SCAN-1** MUST call `provider.getHeadSha(repo)` first. If the SHA equals the stored `headSha` and the scan is not forced, skip the repo and keep its previous entities.
- **CAT-SCAN-2** MUST read the repo config from `REPO_CONFIG_PATHS` in order, treating a 404 as "no config". On parse errors, use the default scopes and add a repo-level warning.
- **CAT-SCAN-3** MUST list files with `urlReader.search()` per scope, filtered by `isRecordFile` and the scope glob.
- **CAT-SCAN-4** MUST read each file with an `etag` when one is cached, and parse it at most once per `sha256(content)` (LRU cache of 5,000 entries).
- **CAT-SCAN-5** MUST resolve settings with `resolveSettings`. The org comes from the first of: frontmatter, scope, repo, mapping rules (CAT-ORGMAP-1), none.
- **CAT-SCAN-6** MUST call `provider.getActivity(repo, recordPaths, cursor)`, then `store.ingestActivity`.
- **CAT-ACT-1** MUST carry on each pull request of `spec.activity.prs` the optional `reviewers` (`hash`, optional `login`, optional `ref`, `approved`) and `commenters` (`hash`, optional `login`, optional `ref`, `reviewComments`, `conversationComments`) of the activity (NODE-ACT-5), at most 20 of each per pull request, those with the most comments first, and MUST leave out `login` unless `showLogins` is `true` (NODE-ACT-4, ADR026). Entities written before this rule have neither field and stay valid. The entity schema allows both fields.
- **CAT-SCAN-7** MUST call `store.recordStatusObservation` for each record whose status differs from its last observation.
- **CAT-SCAN-8** MUST persist `setScanState` with the new SHA, cursor, visibility and `lastScanAt`.
- **CAT-SCAN-9** MUST, when one file fails, log a redacted error and continue with the other files.
- **CAT-SCAN-12** MUST, when one record cannot be built into an entity, leave it out alone and count it with the file errors.
- **CAT-SCAN-13** MUST name the repository, the file and the cause in the log for a file it leaves out, with the cause as `failureCause` writes it: one line, no file content, credential or query string, at most 200 characters.
- **CAT-SCAN-14** MUST read each record’s status with the lifecycle of the template that the text turned out to be (NODE-SET-11), in a component repository (records in `docs/adr` and `rfcs` beside the code) and in a central repository (folders listed in `.backstage/decisions.yaml`) alike, and parse again when that lifecycle differs from the one the record was first read with. `decisionRecords.defaults.templateLifecycles` gives a template another lifecycle (COM-REG-6); a folder’s `lifecycle` and an org unit’s still win over both.
- **CAT-SCAN-10** MUST, when the whole repo fails, keep the previous entities and store `lastError`.
- **CAT-SCAN-11** MUST leave out a redirect stub: a file whose body (after the front matter and a first heading) is at most `decisionRecords.scan.stubs.maxChars` characters (default 400) AND starts with one of `decisionRecords.scan.stubs.patterns` (default: "Moved to ...", "This ... has moved to ...", "This ... has become a proposal"). Both conditions are needed, so a short record that only mentions a move is kept. `enabled: false` turns the check off. A skipped file is counted (`stubsSkipped`) and logged with its path, never silent. A pattern that is not a valid expression, or that repeats a repeated group, MUST fail the configuration and name `decisionRecords.scan.stubs.patterns`.

### Tests

- [ ] **T-CAT-SCAN-1** an unchanged SHA performs no file reads (CAT-SCAN-1)
- [ ] **T-CAT-SCAN-2** config present, absent and invalid (CAT-SCAN-2)
- [ ] **T-CAT-SCAN-3** a fixture repo with 3 scopes and 12 files yields the expected entities (CAT-SCAN-3, CAT-SCAN-5)
- [ ] **T-CAT-SCAN-4** the same content in two files is parsed once (CAT-SCAN-4)
- [x] **T-CAT-ACT-1** a pull request with 25 commenters keeps the 20 with the most comments, reviewers and commenters carry their hashes and counts, no `login` appears with `showLogins` false, a login appears with it true, and an entity without them validates (CAT-ACT-1)
- [ ] **T-CAT-SCAN-5** activity is ingested and status changes are observed (CAT-SCAN-6, CAT-SCAN-7)
- [x] **T-CAT-SCAN-12** a record that cannot be built is left out alone, and the log names its file and no content (CAT-SCAN-12, CAT-SCAN-13)
- [x] **T-CAT-SCAN-14** ACTIVE, DEPRECATED and DRAFT are read as accepted, retired and open in a component repository and in a central one, an RFC beside them keeps the RFC lifecycle, the five example layouts are read as their templates in both, a MADR record is unchanged, and configuration and a folder each override the template’s lifecycle (CAT-SCAN-14)
- [ ] **T-CAT-SCAN-6** a single file error is isolated, and a repo error keeps the previous entities (CAT-SCAN-9, CAT-SCAN-10)
- [ ] **T-CAT-SCAN-11** real redirect files are skipped, counted and logged; short records that mention a move, long ones and empty ones are kept; the limit, patterns and switch come from config; bad patterns are refused (CAT-SCAN-11)

## 5. Org mapping rules

### Rules

- **CAT-ORGMAP-1** MUST evaluate the stored org rules (`store.listOrgRules()`) by ascending `priority`, then by creation time. The first match wins.
- **CAT-ORGMAP-2** MUST match a `central-path` rule as a glob against `repoKey + ':' + filePath`.
- **CAT-ORGMAP-3** MUST match the `github-topic`, `gitlab-group`, `bitbucket-project` and `azure-project` rules against `provider.getRepoMetadata(repo)`, fetched once per repo per scan.

### Tests

- [ ] **T-CAT-ORGMAP-1** priority ordering, each rule kind, and no match (CAT-ORGMAP-1 … CAT-ORGMAP-3)

## 6. Entity shape and emission

### Interface

```yaml
apiVersion: decisions.backstage.io/v1alpha1
kind: ADR # or RFC
metadata:
  name: <decisionEntityName(...)> # SPEC-01 COM-NAME-*
  namespace: default # decisionRecords.catalog.namespace
  title: <parsed.title>
  description: <first 300 chars of the first section>
  tags: <resolved.tags> # lower-case, [a-z0-9:+#-], max 30
  labels:
    decisions.backstage.io/status: <status id>
    decisions.backstage.io/status-category: <category>
    decisions.backstage.io/location: central | service
  annotations:
    decisions.backstage.io/source-location: url:<file browse url>
    backstage.io/source-location: url:<directory browse url>
    backstage.io/view-url: <file browse url>
    backstage.io/edit-url: <file edit url>
    decisions.backstage.io/repo: <repoKey>
    decisions.backstage.io/scope: <scopeId>
    decisions.backstage.io/template: <template id>
    decisions.backstage.io/content-hash: <sha256>
spec: <DecisionRecordSpec> # SPEC-01 §3
```

### Rules

- **CAT-ENT-1** MUST produce entities that validate against the SPEC-01 schemas.
- **CAT-ENT-2** MUST set `spec.owner` to `group:default/unknown` when no layer resolves an owner, and add warning `BROKEN_LINK` with detail `owner`.
- **CAT-ENT-3** MUST use `locationKey = 'decision-records:repo:' + repoKey` for repo entities, and `'decision-records:draft:' + id` for drafts.
- **CAT-ENT-4** MUST emit **delta** mutations: `added` is the current entities, and `removed` is the refs that were previously emitted but are now absent. Compute both with `store.getEmittedRefs` and `store.setEmittedRefs`.
- **CAT-ENT-5** MUST emit a **full** mutation only on the first run after startup, when no emitted refs are stored.
- **CAT-ENT-6** MUST emit DB drafts (`store.listDrafts`) with `spec.lifecycleState: 'draft'` and the label `decisions.backstage.io/draft: 'true'`.
- **CAT-ENT-7** MUST record on every record entity the visibility of its repository (`decisions.backstage.io/repo-visibility`), asking the provider when discovery did not say, and `private` when it cannot be found out, and, when the repository's config has a `publish.confluence` block, that block as JSON (`decisions.backstage.io/publish-confluence`). The publisher relies on the first to keep private decisions out of the target.

### Tests

- [ ] **T-CAT-ENT-1** a snapshot of one full entity (CAT-ENT-1)
- [ ] **T-CAT-ENT-2** owner fallback (CAT-ENT-2)
- [ ] **T-CAT-ENT-3** a delta run with one added, one changed and one removed record (CAT-ENT-3, CAT-ENT-4)
- [ ] **T-CAT-ENT-4** the first run is a full mutation (CAT-ENT-5)
- [ ] **T-CAT-ENT-5** drafts are emitted with the label (CAT-ENT-6)
- [x] **T-CAT-ENT-9** the entity carries the repository visibility (`private` when unknown) and the publish block only when there is one (CAT-ENT-7)
- [x] **T-CAT-ENT-10** a repository listed without a visibility has the provider's answer, and `private` when it fails (CAT-ENT-7)

## 7. Events (webhook-driven delta scans)

### Rules

- **CAT-EVT-1** MUST subscribe with id `decision-records-scm` to the topics `github`, `gitlab`, `bitbucketCloud`, `bitbucketServer` and `azure`, which are the same names that BE-HOOK-4 publishes.
- **CAT-EVT-2** MUST enqueue a delta scan when a `push` event's `changedPaths` intersect a record scope or a repo-config path.
- **CAT-EVT-3** MUST enqueue an activity-only refresh (no file reads) for `pull_request`, `review` and `comment` events.
- **CAT-EVT-4** MUST ignore events for repos that were never discovered.

### Tests

- [ ] **T-CAT-EVT-1** a push touching `docs/adr/x.md` triggers a scan, and one touching `src/x.ts` does not (CAT-EVT-2)
- [ ] **T-CAT-EVT-2** a PR event triggers an activity-only refresh (CAT-EVT-3)
- [ ] **T-CAT-EVT-3** an unknown repo is ignored (CAT-EVT-4)

## 8. Mirrors (ADR013)

### Rules

- **CAT-MIR-1** MUST group entities by frontmatter `id` after each full scan, and after each delta scan for the affected ids.
- **CAT-MIR-2** MUST pick the canonical entity in this order:
  1. the entity that the others reference via `canonical`
  2. otherwise the `service`-location entity
  3. otherwise the first by `repoKey` order
- **CAT-MIR-3** MUST emit only the canonical entity, with the other source URLs listed in `spec.mirrors`.
- **CAT-MIR-4** MUST add warning `MIRROR_CONFLICT` to the canonical entity when rule 1 of CAT-MIR-2 did not decide and the copies' content hashes differ.

### Tests

- [ ] **T-CAT-MIR-1** no mirror, a clean mirror, an explicit canonical, and a conflict (CAT-MIR-1 … CAT-MIR-4)

## 9. Processor

### Rules

- **CAT-PROC-1** MUST return `'DecisionRecordProcessor'` from `getProcessorName()`.
- **CAT-PROC-2** MUST, in `validateEntityKind`, validate decision kinds against the SPEC-01 schemas: return `true`, or throw `InputError` with the messages. It MUST return `false` for every other kind.
- **CAT-PROC-3** MUST, in `preProcessEntity`, check `spec.status` against the lifecycle `spec.lifecycle`. On a mismatch, set the lifecycle's `initial` status and its category, and add warning `UNKNOWN_STATUS`. It MUST NOT throw.
- **CAT-PROC-4** MUST resolve shorthand refs such as `ADR-0005` within the same repo and scope by `spec.number`, using a catalog query cached for 60 s per batch.
- **CAT-PROC-5** MUST resolve `path:` refs by matching the `decisions.backstage.io/source-location` annotation.
- **CAT-PROC-6** MUST emit both directions of each relation:

  | Source field          | Forward        | Reverse         |
  | --------------------- | -------------- | --------------- |
  | `spec.owner`          | `ownedBy`      | `ownerOf`       |
  | `spec.org`            | `partOfOrg`    | `hasRecord`     |
  | `spec.decisionFor[]`  | `decisionFor`  | `hasDecision`   |
  | `spec.supersedes[]`   | `supersedes`   | `supersededBy`  |
  | `spec.supersededBy[]` | `supersededBy` | `supersedes`    |
  | `spec.relatesTo[]`    | `relatesTo`    | `relatesTo`     |
  | `spec.implementsRfc`  | `implements`   | `implementedBy` |

- **CAT-PROC-7** MUST NOT emit `generalError` for an unresolved ref. It records warning `BROKEN_LINK` instead, so the entity is still ingested.
- **CAT-PROC-8** MUST record warning `UNKNOWN_TAG` for any tag not in `decisionRecords.taxonomy.tags`, when that list is configured.

### Tests

- [ ] **T-CAT-PROC-1** schema validation passes, fails, and ignores other kinds (CAT-PROC-2)
- [ ] **T-CAT-PROC-2** an unknown custom status is rewritten to initial with a warning (CAT-PROC-3)
- [ ] **T-CAT-PROC-3** shorthand and path resolution, hit and miss (CAT-PROC-4, CAT-PROC-5)
- [ ] **T-CAT-PROC-4** every row of the relation table (CAT-PROC-6)
- [ ] **T-CAT-PROC-5** a broken link still ingests the entity (CAT-PROC-7)
- [ ] **T-CAT-PROC-6** a taxonomy warning (CAT-PROC-8)

## 10. Org entity provider (ADR006)

### Rules

- **CAT-ORG-1** MUST refresh every 5 minutes, and on event topic `decision-records.org-units.changed`.
- **CAT-ORG-2** MUST emit one `Group` per unit:
  - `metadata.name = id`
  - `spec.type`, `spec.profile.displayName`, `spec.parent` and `spec.children` from the unit
  - annotation `decisions.backstage.io/managed-by: decision-records`
- **CAT-ORG-3** MUST skip a unit when a `Group` with the same name already exists from another location (YAML wins), and call `store.markOrgUnitShadowed(id, true)`.
- **CAT-ORG-4** MUST emit a full mutation with `locationKey = 'decision-records:orgs'`.

### Tests

- [ ] **T-CAT-ORG-1** tree emission, including `children` (CAT-ORG-2)
- [ ] **T-CAT-ORG-2** YAML shadowing (CAT-ORG-3)
- [ ] **T-CAT-ORG-3** re-parenting updates both parents (CAT-ORG-2)

## Additional coverage tests

These tests cover MUST rules that the area test lists above do not.

- [ ] **T-CAT-COV-1** startTestBackend with the module → provider, org provider and processor are registered with the catalog extension point mock (covers CAT-MOD-1)
- [ ] **T-CAT-COV-2** a provider added through `decisionScmExtensionPoint` is used for its host (covers CAT-MOD-2)
- [ ] **T-CAT-COV-3** without eventsServiceRef the module starts and logs one info line (covers CAT-MOD-3)
- [ ] **T-CAT-COV-4** covered by `yarn tsc` against installed typings (no test file; tick in review) (covers CAT-MOD-4)
- [ ] **T-CAT-COV-5** after a scan `setScanState` receives the new SHA, cursor, visibility and timestamp (covers CAT-SCAN-8)
- [ ] **T-CAT-COV-6** subscription id and topic list equal the documented values (covers CAT-EVT-1)
- [ ] **T-CAT-COV-7** scheduler task frequency is 5 minutes and the org-units-changed event triggers a refresh (covers CAT-ORG-1)
- [ ] **T-CAT-COV-8** mutation type is full with locationKey `decision-records:orgs` (covers CAT-ORG-4)
- [ ] **T-CAT-COV-9** `getProcessorName()` returns `DecisionRecordProcessor` (covers CAT-PROC-1)

## Done when

- [ ] Every T-CAT test passes with 100% coverage.
- [ ] With the dev app pointed at `fixtures/repos` (`file:` integration), `/catalog?filters[kind]=adr` lists the fixture ADRs, with relations visible in the catalog graph.
