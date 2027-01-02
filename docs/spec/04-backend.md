---
id: SPEC-04
title: Backend plugin (database, REST API, services, webhooks, diagrams, audit, config)
package: '@gpachnanda/plugin-decision-records-backend'
depends_on: [SPEC-01, SPEC-02]
adrs: [ADR004, ADR006, ADR008, ADR009, ADR011, ADR014, ADR015, ADR016, ADR018]
milestone: M4
req_prefix: BE
---

# SPEC-04 · Backend plugin

> **Summary:** The backend owns the database (org units, drafts, git activity, metrics snapshots, publish
> state), the REST API that the frontend uses, authoring through PRs, the publish orchestration, diagram rendering,
> webhook intake, auditing and the complete configuration tree.

## At a glance

|          |                                                                                                                                       |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Package  | `@gpachnanda/plugin-decision-records-backend` (`backend-plugin`, pluginId `decision-records`)                                         |
| Owns     | The DB schema, `/api/decision-records/*`, the store service factory, the template, lifecycle and publisher registries, the daily jobs |
| Used by  | The frontend (HTTP), the catalog module (store service), the search module (HTTP)                                                     |
| Must not | Return data from repos the user cannot read, store secrets, or compute metrics on the request path                                    |

```text
src/
  plugin.ts                    config.ts                storeServiceFactory.ts
  database/migrations/*.js     database/DecisionRecordsDatabase.ts
  services/ AccessService.ts OrgUnitService.ts TemplateService.ts LifecycleService.ts DraftService.ts
            AuthoringService.ts MetricsService.ts PublishService.ts DiagramService.ts
  metrics/  computeHealth.ts computeAdoption.ts computeDashboard.ts   (pure, SPEC-09)
  router/   createRouter.ts pagination.ts routes/*.ts
  webhooks/ createWebhookRouter.ts
  jobs/     dailyMetricsJob.ts retentionJob.ts autoPublishJob.ts
```

## 1. Plugin wiring

### Rules

- **BE-PLUG-1** MUST use `createBackendPlugin({ pluginId: 'decision-records' })`.
- **BE-PLUG-2** MUST register `decisionTemplatesExtensionPoint`, `decisionPublishersExtensionPoint` and `decisionRenderersExtensionPoint`, and collect all registrations before `init`.
- **BE-PLUG-3** MUST depend on these core services: `logger`, `rootConfig`, `database`, `scheduler`, `httpRouter`, `httpAuth`, `userInfo`, `auth`, `discovery`, `permissions`, `permissionsRegistry`, `cache`, `auditor` and `urlReader`. It also depends on `catalogServiceRef`, and optionally on `eventsServiceRef`.
- **BE-PLUG-4** MUST register all permissions with `permissionsRegistry.addPermissions(decisionRecordsPermissions)`.

## 2. Database

### Interface

```text
(org_units lives in the org-units plugin's own database: ADR024)
org_unit_rules     id uuid PK | unit_id FK CASCADE | kind | value | priority int=100 | created_at
                   INDEX(unit_id) INDEX(kind,value)
lifecycles         id text PK | kind | definition jsonb | created_by | created_at | updated_at       (custom only)
templates          id text PK | kind | definition jsonb | created_by | created_at | updated_at       (custom only)
drafts             id uuid PK | kind | title | markdown (≤1MB) | target jsonb | author_ref | status
                   | created_at | updated_at | exported_pr_url      INDEX(author_ref)
repo_scan_state    repo_key PK | head_sha | activity_cursor | visibility | last_scan_at | last_error
emitted_refs       location_key PK | refs jsonb
record_status      id bigserial PK | entity_ref | status | category | observed_at     INDEX(entity_ref, observed_at)
record_warnings    entity_ref | code | detail | first_seen | last_seen      PK(entity_ref, code)
git_commits        repo_key | sha | path | author_hash | author_ref | committed_at | additions | deletions
                   PK(repo_key, sha, path) INDEX(repo_key, path)
pull_requests      repo_key | number | url | state | title | paths jsonb | opened_at | merged_at | closed_at
                   | first_review_at | author_hash | author_ref | approvals | comment_count | review_threads
                   | resolved_threads | participants | reviewer_hashes jsonb | updated_at
                   PK(repo_key, number) INDEX(state)
pr_records         repo_key | number | entity_ref        PK(repo_key, number, entity_ref) INDEX(entity_ref)
branches           repo_key | name | paths jsonb | last_commit_at | ahead_by     PK(repo_key, name)
metric_snapshots   unit_id ('__all__' = company) | day date | data jsonb        PK(unit_id, day)
publish_state      entity_ref | target | space | external_id | external_url | content_hash | source_hash | version | last_status
                   | last_error | updated_at          PK(entity_ref, target)
webhook_deliveries delivery_id PK | scm | received_at    INDEX(received_at)
saved_searches     id uuid PK | owner_ref | name | query jsonb | shared bool | created_at   INDEX(owner_ref)
diagram_cache      hash PK | type | format | bytes | rendered_by | created_at | last_hit_at
```

### Rules

- **BE-DB-1** MUST write migrations as plain-JS knex files that run on both PostgreSQL and SQLite.
- **BE-DB-2** MUST store timestamps as UTC with time zone, and generate ids in code with `crypto.randomUUID()`.
- **BE-DB-3** MUST NOT store secrets, emails, comment bodies or file contents (drafts excepted) in any table.
- **BE-DB-4** MUST run `retentionJob` daily. It deletes:
  - `git_commits` and `pull_requests` rows older than `privacy.retentionDays` (default 400)
  - `webhook_deliveries` older than 7 days
  - `diagram_cache` rows not hit for 30 days
- **BE-DB-5** MUST provide `eraseIdentity(authorHash)`, which replaces the hash and the ref with `'erased'` everywhere.

### Tests

- [ ] **T-BE-DB-1** migrations up and down on PostgreSQL and SQLite with `TestDatabases` (verify the db ids in the installed `@backstage/backend-test-utils`) (BE-DB-1)
- [ ] **T-BE-DB-2** a test per store method (BE-STORE-1)
- [ ] **T-BE-DB-3** retention and erasure (BE-DB-4, BE-DB-5)

## 3. Store service factory

### Rules

- **BE-STORE-1** MUST provide `decisionRecordsStoreServiceRef` through `createServiceFactory`, backed by `DecisionRecordsDatabase`, and export it as `decisionRecordsStoreServiceFactory`.
- **BE-STORE-2** MUST make `getLifecycles()` and `getTemplates()` return the merged registries (BE-TPL-1, BE-LIFE-1).

## 4. Services

### 4.1 Access (ADR014 §3)

#### Rules

- **BE-ACC-1** MUST let `canReadRepo(credentials, repoKey)` return `true` for `public` repos, and for `internal` repos when the user is authenticated.
- **BE-ACC-2** MUST decide `private` repos by intersecting the user's `ownershipEntityRefs` (from `userInfo`) with the provider's `listReadPrincipals`. Teams map to Groups through the SCM team annotations.
- **BE-ACC-3** MUST return **false** whenever access cannot be resolved (fail closed).
- **BE-ACC-4** MUST cache each decision for 5 min per (user, repo) in `CacheService`.
- **BE-ACC-5** MUST let `filterReadable(credentials, refs[])` batch the checks, issuing at most one provider call per repo.

#### Tests

- [ ] **T-BE-ACC-1** public, internal, private allowed, private denied, unresolvable → deny, cache hit (BE-ACC-1 … BE-ACC-5)

### 4.2 Org units

#### Rules

- **BE-ORG-1** MUST validate the id against the catalog name rules, and that the parent exists.
- **BE-ORG-2** MUST reject any move that would make a unit its own ancestor.
- **BE-ORG-3** MUST reject edits to `shadowed` units with `ConflictError`.
- **BE-ORG-4** MUST allow deletion only of units without children, and delete their rules too.
- **BE-ORG-5** MUST, after every change, publish the event `decision-records.org-units.changed` and an auditor event.

#### Tests

- [ ] **T-BE-ORG-1** create, rename, re-parent, the cycle rejected, the shadowed edit rejected, delete with children rejected, and the event published (BE-ORG-1 … BE-ORG-5)

### 4.3 Templates and lifecycles (ADR007, ADR018)

#### Rules

- **BE-TPL-1** MUST merge templates in this order: built-ins, extension point, app-config `decisionRecords.templates[]`, DB custom, then repo-provided templates (loaded lazily from `.backstage/decision-templates/*.md` plus a sidecar `*.yaml`).
- **BE-TPL-2** MUST reject any attempt to override a built-in id with `ConflictError`.
- **BE-TPL-3** MUST require `template.manage` for writes to DB templates.
- **BE-LIFE-1** MUST merge lifecycles in this order: built-ins, extension point (`addLifecycles`), app-config `decisionRecords.lifecycles[]`, DB custom. It MUST apply `defaults.lifecycles` with `registry.setDefault`.
- **BE-LIFE-2** MUST require `lifecycle.manage` for writes, and validate with `lifecycleSchema`.
- **BE-LIFE-3** MUST reject deleting a lifecycle that any org unit or repo scope still references, with `ConflictError` listing the references.

#### Tests

- [ ] **T-BE-TPL-1** merge order and built-in protection (BE-TPL-1, BE-TPL-2)
- [ ] **T-BE-LIFE-1** merge order, the default override, and delete-in-use rejected (BE-LIFE-1 … BE-LIFE-3)

### 4.4 Drafts (ADR004 `db` mode)

#### Rules

- **BE-DRAFT-1** MUST make drafts readable only by their author, or by holders of `draft.read`.
- **BE-DRAFT-2** MUST implement `export(draftId)` by calling `AuthoringService.openPr`, then storing `exported_pr_url`.

### 4.5 Authoring (ADR004, ADR013, ADR014 §2)

#### Interface

```ts
export interface AuthoringRequest {
  kind: DecisionKind;
  templateId: string;
  target: 'central' | 'component' | 'both';
  componentRef?: string;
  centralRepo?: string;
  scopeId?: string;
  title: string;
  status?: string; // status id; must be in the resolved lifecycle
  owner?: string;
  decisionFor?: string[];
  implementsRfc?: string;
  tags?: string[];
  sections: Record<string, string>; // heading → markdown body
}
```

#### Rules

- **BE-AUTH-1** MUST resolve the settings for the target. `readonly` → `NotAllowedError`. `db` and not an export → create a draft instead.
- **BE-AUTH-2** MUST require `record.create`, and that the target repo is in `decisionRecords.authoring.allowedRepos`.
- **BE-AUTH-3** MUST compute the next number as `max(spec.number in scope, numbers parsed from open PR branch names) + 1`, and reserve it for 10 min in `CacheService` under the key `reserve:<repoKey>:<scope>:<n>`.
- **BE-AUTH-4** MUST render the skeleton, fill the sections, and prepend the YAML frontmatter. It MUST then re-parse the result and reject it with `InputError` if any required section is missing.
- **BE-AUTH-CRYPTO** MUST accept `crypto`, at most 20 algorithm names, checked like the other lists, and write them to the
  front matter.
- **BE-AUTH-5** MUST reject a `status` that is not in the resolved lifecycle, or that is not an allowed transition from the lifecycle's `initial`.
- **BE-AUTH-6** MUST name the branch `<kind lower-case>/<pad4(n)>-<slug(title)[0..40]>` and the file `<scope dir>/<pad4(n)>-<slug(title)>.md`.
- **BE-AUTH-7** MUST, for `both`, open the canonical PR in the component repo, and a second PR in the central repo with frontmatter `canonical:` pointing at the first and the same `id`.
- **BE-AUTH-8** MUST write the PR body as:

  - "Proposed via Backstage by `<userRef>`"
  - the record link
  - the required-sections checklist

  The commit message gets a `Co-authored-by` trailer.

- **BE-AUTH-9** MUST audit `record-pr-open` with `{ repoKey, prUrl, kind }`.
- **BE-AUTH-10** MUST refuse, before anything is opened, a title, owner, status or RFC link with a line break or another control character, and a tag or a link with a line break, a control character, a comma or a square bracket. Such a value would add a front matter key or a commit trailer, or break the list it is written in, instead of being a value.
- **BE-AUTH-11** MUST answer `GET /authoring/capability?componentRef=` with `{canPropose, reason?}` so a client can disable a proposal before the user fills in a form. A proposal is possible only when the mode is `pr`, the repository is allowed, the credential that would open the pull request can write to the repository, and the caller holds `record.create`. That credential is the user's own GitHub token when the request carries one in the `X-GitHub-Token` header, and otherwise the dedicated authoring App; the user's token wins when both exist (SCM-GH-2a). The same header carries the token to `POST /records/pr`. The token is used for that request only, is never logged, stored or returned, and a malformed one is refused with a 400 that does not quote it. The reason is one of `readonly`, `draft-only`, `no-repository`, `repository-not-allowed`, `no-identity` (no user token and no App), `read-only` (the credential cannot write to the repository) or `no-permission`. An error that is not one of these is not hidden as a refusal.

#### Tests

- [ ] **T-BE-AUTH-1** mode matrix: readonly, pr and db, each for create and for export (BE-AUTH-1)
- [ ] **T-BE-AUTH-2** a non-allowed repo is refused (BE-AUTH-2)
- [ ] **T-BE-AUTH-3** two concurrent requests get different numbers (BE-AUTH-3)
- [ ] **T-BE-AUTH-4** rendering with every built-in template, plus a missing section rejected (BE-AUTH-4)
- [ ] **T-BE-AUTH-5** a custom-lifecycle status is accepted, and a foreign status is rejected (BE-AUTH-5)
- [ ] **T-BE-AUTH-6** `both` opens two PRs with matching ids (BE-AUTH-7)
- [ ] **T-BE-AUTH-10** a line break or control character in any of those fields, and a comma or bracket in a tag or a link, is refused and no pull request is opened (BE-AUTH-10)
- [x] **T-BE-AUTH-11** the capability is refused with each reason, allowed otherwise, and a caller without `record.create` is refused without the service being called; the user's token reaches the check and the pull request from the `X-GitHub-Token` header, and a malformed one is refused without being quoted (BE-AUTH-11)
- [ ] **T-BE-AUTH-7** no secret appears in a thrown error (NODE-SEC-1)

### 4.6 Metrics

#### Rules

- **BE-MET-1** MUST serve metrics only from `metric_snapshots`.
- **BE-MET-2** MUST compute snapshots only in `dailyMetricsJob` (02:00 UTC, `scope: 'global'`), using the pure functions from SPEC-09.
- **BE-MET-3** MUST compute today's snapshot lazily under the cache lock `metrics-lock` when it is missing at request time.
- **BE-MET-4** MUST filter the per-record issue lists through `AccessService.filterReadable`.

### 4.7 Publishing (ADR008, ADR015)

#### Rules

- **BE-PUB-1** MUST check, in this order:

  1. the kill switch
  2. the permission (`record.publish`, for users)
  3. `AccessService` (for users)
  4. the resolved settings
  5. the space allowlist

  It MUST then build a `PublishableRecord` with pre-rendered diagrams and call the publisher. A record whose entity has no repository visibility counts as `private`. The diagrams are built from where the record is (BE-DIA-8); one without an image is published as its source (CONF-PUB-8). `publish_state.content_hash` is the `publishContentHash` of what was sent and `source_hash` the entity's `content-hash` annotation.

- **BE-PUB-2** MUST upsert `publish_state` and audit `record-publish` with the result.
- **BE-PUB-3** MUST, in auto mode, run `autoPublishJob` on the publisher's schedule (`decisionRecords.publishers.<id>.schedule`, a Backstage schedule: cron or frequency; every 10 minutes when it is not set). The job publishes the decision entities whose `content-hash` annotation differs from `publish_state.source_hash` and whose mode is `auto` (repository config, else org unit, else publisher), through `p-limit(concurrency)`.
- **BE-PUB-4** MUST retry with exponential backoff (3 attempts). After the final failure, it adds warning `PUBLISH_FAILED`.
- **BE-PUB-5** MUST let the person publishing choose where to publish: `POST /publish/:target` takes `{ orgs?: Array<{ org: string, space?: string, parent?: string }>, space?: string, parent?: string }`. It publishes every record of each chosen org unit and its descendants, to the first of: the org's own `space` in the request, the request's `space`, the org unit's configured space, the publisher's `defaultSpace`. A space that is not on the publisher's allowlist MUST be refused with 400 before anything is sent, so one request can publish one or many orgs to one or many spaces.
- **BE-PUB-6** MUST serve `GET /publish/targets` for the picker: the publishers, each with its allowed spaces, default space, mode and schedule, and the org units with the space and mode they resolve to. It MUST NOT return a credential, and only to a caller with `record.publish`.
- **BE-PUB-7** MUST publish at most `concurrency` records at a time per publisher, so one request cannot use up the target's rate limit.
- **BE-PUB-8** MUST choose where a record goes from the nearest org unit that says, walking from its own unit up: `decisionRecords.publishers.<id>.orgs.<unit>` in app-config, else the unit's own settings, each of `space` and `parentPageId`. The space is the request's, else the repository's, else the nearest unit's, else `defaultSpace`. The parent page is the request's `parent` (top level, or per org), else the repository's `parentPageId`, else the nearest unit's whose space is the one being published to. A parent page declared for a unit stands for it: the page tree below it starts with that unit's children. A page already published is not moved.
- **BE-PUB-9** MUST link each record to `<base>/catalog/<namespace>/<kind>/<name>`, where `<base>` is `decisionRecords.publishers.<id>.backstageUrl`, else `app.baseUrl`. The link is part of `publishContentHash`, so a new address updates the pages at their next publish.
- **BE-PUB-10** MUST give the publisher the record's `location` and the name of its owning unit, and include the publisher's `layoutKey` and the chosen parent page in `publishContentHash`.
- **BE-PUB-11** MUST send a private record with `allowPrivate: true` only when `decisionRecords.publishers.<id>.privateRepos.publish` is true and neither its org unit nor one above it sets `confluence.allowPrivate: false`. It then sends `access` and `readGroups`: those of the nearest unit that names some (`orgs.<unit>.readGroups`), else `privateRepos.groups`.
- **BE-PUB-15** MUST keep a failure with its record: whatever throws while one record is sent or audited, the others are still sent, and that record is reported `failed`.
- **BE-PUB-16** MUST log, for a record that failed, was refused or carries a warning, its ref, its source location, the target and the cause (as `failureCause` writes it). A record refused again is not logged again, and one that is switched off is not logged.
- **BE-PUB-17** MUST, when several publishers of one type are configured (`decisionRecords.publishers.<id>.type`, default the id), send a record only to those that serve it: publishers may list org units in `units`; the nearest unit, from the record's own unit up, that one of them lists belongs to the publishers that list it, and a record that no listed unit covers belongs to those with no list. `publishMany` and `autoPublish` leave the other records out; publishing one of them by name answers `refused` with reason `other-instance`.
- **BE-PUB-18** MUST hold a unit's claim whether or not the claiming publisher is switched on, and when the org tree does not know the record's unit, so a claimed unit's records never fall back to another instance.
- **BE-PUB-19** MUST list under each org unit in `GET /publish/targets` only the publishers that serve it, and MUST log, once, a listed unit that is not an org unit.
- **BE-PUB-20** MUST also take `records?: string[]` in `POST /publish/:target`, 1 to 100 ADR or RFC entity refs, and then publish those records only, each once. It answers for every ref: a record the caller may not publish is `refused` with `not-permitted`, one the caller cannot see `not-found`, one another instance serves `other-instance`. `records` with `orgs`, an empty list, or more than 100 are refused with 400, so an empty choice never publishes everything.
- **BE-PUB-21** MUST, on each scheduled run of a publisher, in `auto` and `manual` mode alike, call `retire(externalId, 'superseded')` for every record it serves whose status category is `superseded` and whose page it has published, unless the publisher, the org unit or the repository has publishing switched off. It runs after BE-PUB-3, records the state `retired`, and does not call again while the state says so; publishing the record again clears it, and the next run restores the banner. The stored version advances only when the banner is the sole change since the last publish, so drift is still detected. A failure is logged once and tried again. A record that has left the catalog is not marked: a scanning fault could otherwise mark live decisions as removed.

#### Tests

- [x] **T-BE-PUB-15** one record that cannot be sent, or an audit that fails, stops nothing else (BE-PUB-15)
- [x] **T-BE-PUB-16** failures and warnings are logged with the file and cause, and a repeated refusal once (BE-PUB-16)
- [x] **T-BE-PUB-17** a claimed unit's records go to its instance only, on request, in bulk and automatically (BE-PUB-17)
- [x] **T-BE-PUB-18** claims cover descendants, the nearest wins, they hold when off or unknown, and other types are unaffected (BE-PUB-17, BE-PUB-18)
- [x] **T-BE-PUB-19** the targets show who serves each unit, and an unknown listed unit is warned about once (BE-PUB-19)
- [x] **T-BE-PUB-20** named records are published once each with an answer for every one, and an empty, long or mixed request is refused (BE-PUB-20)
- [x] **T-BE-PUB-21** superseded pages get the banner once in either mode, hand edits stay detectable, failures are retried and said once, and a switched-off or unserved publisher does nothing (BE-PUB-21)
- [x] **T-BE-PUB-1** each refusal step in order, then the happy path (BE-PUB-1, BE-PUB-2)
- [x] **T-BE-PUB-2** the auto job publishes only changed records (BE-PUB-3)
- [x] **T-BE-PUB-3** retry, then warning (BE-PUB-4)
- [x] **T-BE-PUB-4** one request publishes two orgs to two spaces; the request's space, the org's space and the default are used in that order; a space off the allowlist is a 400 and nothing is sent (BE-PUB-5)
- [x] **T-BE-PUB-5** the targets endpoint lists spaces, modes and the orgs' resolved spaces, needs `record.publish`, and has no credential (BE-PUB-6)
- [x] **T-BE-PUB-6** no more than `concurrency` publishes run at once (BE-PUB-7)
- [x] **T-BE-PUB-7** the record carries the images of its diagrams (BE-PUB-1)
- [x] **T-BE-PUB-8** a renderer a module registered draws a diagram (BE-DIA-8)
- [x] **T-BE-PUB-9** sub-orgs inherit a space and a parent page, and the levels the parent stands for are not made again (BE-PUB-8)
- [x] **T-BE-PUB-10** the request can name the parent page (BE-PUB-8)
- [x] **T-BE-PUB-11** the link uses the publisher's `backstageUrl`, else `app.baseUrl` (BE-PUB-9)
- [x] **T-BE-PUB-13** private repositories stay unpublished until the owner turns them on, whatever a unit says (BE-PUB-11)
- [x] **T-BE-PUB-14** when on, the nearest unit's groups are sent, else the configured ones, and a unit can opt out (BE-PUB-11)
- [x] **T-BE-PUB-12** the record carries the owning unit and the kind of repository, and a new layout changes its hash (BE-PUB-10)

### 4.8 Diagrams (ADR016)

#### Rules

- **BE-DIA-1** MUST return, for `diagrams/:index`, the first of these that exists (ADR019 §2):

  1. a repo image (tier 0)
  2. a cached image
  3. a Node render for `nodeCapable` types (`@viz-js/viz`, `nomnoml`, `vega`)
  4. a tier-2 server render
  5. otherwise 404 `{ reason: "client-rendered" | "renderer-not-configured" }`

  The cache key is `sha256(type + rendererLibraryVersion + source)`. Each render step uses `AbortSignal.timeout(LIMITS.renderTimeoutMs)`.

- **BE-DIA-8** MUST, when publishing, give every diagram of the record, in order: a repository PNG, JPEG, GIF or WebP as it is; a repository SVG sanitised (BE-DIA-2); anything else (a fenced block, or a source file such as `.puml`) drawn by the first registered renderer that supports its type, as PNG, or as sanitised SVG when the renderer has no PNG. A rendered image is cached for a day by `sha256(renderer id + type + source)`. A diagram that cannot be read or drawn has no image, a warning is logged, and publishing goes on.
- **BE-DIA-2** MUST sanitise every SVG before caching or returning it, with `sanitizeSvg(svg, DOMPurify(new JSDOM("").window))` from SPEC-01 (COM-SVG-\*). The jsdom window is created once per process and reused.
- **BE-DIA-3** MUST obtain renderers only from `decisionRenderersExtensionPoint`. The core backend ships none. When no registered renderer supports a tier-2 type, it returns 404 `{ reason: "renderer-not-configured" }`.
- **BE-DIA-4** MUST make `fetchAsset` reject any path that escapes the repo root, any extension outside the allowlist, and any file over 5 MB.
- **BE-DIA-5** MUST NOT run a headless browser or Java on the server. Formats without a Node-capable library are rendered only in the browser, then uploaded (BE-DIA-7).
- **BE-DIA-6** MUST expose `decisionRecords.diagrams.client.disabled` (a list of tier-1 types) through `GET /settings/diagrams`, so the frontend can skip loading those libraries.
- **BE-DIA-7** MUST accept `PUT /records/:kind/:ns/:name/diagrams/:index.svg` only when all of these hold:

  - the caller has `record.publish` and can read the repo;
  - `X-Diagram-Hash` equals the hash computed from the diagram source **read from git by the server**;
  - the body is at most `LIMITS.diagramOutputBytes`.

  It then sanitises the SVG (BE-DIA-2), stores it in `diagram_cache` with `rendered_by`, and audits `diagram-upload`. A hash mismatch → 409.

#### Tests

- [ ] **T-BE-DIA-1** cache order and timeout (BE-DIA-1)
- [ ] **T-BE-DIA-2** an XSS SVG corpus comes out sanitised (BE-DIA-2)
- [ ] **T-BE-DIA-3** public renderer refused, then allowed by flag (BE-DIA-3)
- [x] **T-BE-DIA-4** traversal, bad extension and size limit (BE-DIA-4)
- [ ] **T-BE-DIA-5** Node render for Graphviz, Nomnoml and Vega; mermaid → 404 client-rendered (BE-DIA-1, BE-DIA-5)
- [ ] **T-BE-DIA-7** `GET /settings/diagrams` returns the configured `client.disabled` list (BE-DIA-6)
- [x] **T-BE-DIA-8** repository images are used as they are, and SVG is sanitised (BE-DIA-8, BE-DIA-2)
- [x] **T-BE-DIA-9** inline and file diagrams are drawn as PNG, or SVG when there is none (BE-DIA-8)
- [x] **T-BE-DIA-10** what cannot be read or drawn has no image, and an oversize source or image is refused (BE-DIA-8)
- [ ] **T-BE-DIA-6** upload: no permission → 403, hash mismatch → 409, oversize → 413, an XSS SVG is stored sanitised, audit event written (BE-DIA-7)

### 4.9 Optional renderer module (`plugin-decision-records-backend-module-diagram-renderer`, ADR019)

#### Rules

- **BE-RMOD-1** MUST be a separate `backend-plugin-module` (pluginId `decision-records`) that registers one `DiagramRenderer` per configured renderer through `decisionRenderersExtensionPoint`.
- **BE-RMOD-2** MUST call the renderer over `fetch`: Kroki uses `POST {url}/{type}/{format}` with a plain-text body (draw.io is its `diagramsnet` type), and the PlantUML server uses `POST {url}/{format}`. It MUST NOT use a vendor SDK.
- **BE-RMOD-3** MUST refuse to register a renderer whose URL is a public host (`kroki.io`, `plantuml.com`, `*.diagrams.net`) unless `allowPublicRenderer: true` is set, and MUST log the refusal at startup.
- **BE-RMOD-4** MUST cap the response size at `LIMITS.diagramOutputBytes` and abort on timeout.

#### Tests

- [x] **T-BE-RMOD-1** Kroki and PlantUML request shapes against msw (BE-RMOD-1, BE-RMOD-2)
- [x] **T-BE-RMOD-2** a public host is refused, then allowed by the flag (BE-RMOD-3)
- [x] **T-BE-RMOD-3** an oversize response or a timeout aborts (BE-RMOD-4)
- [x] **T-BE-RMOD-4** each configured renderer is registered with the backend (BE-RMOD-1)

## 5. REST API (`/api/decision-records`)

### Rules

- **BE-API-1** MUST read credentials with `httpAuth.credentials(req)` on every route except `/health` and `/webhooks/*`.
- **BE-API-2** MUST validate every input with zod, and map errors through `MiddlewareFactory.error()`.
- **BE-API-3** MUST paginate list routes with `limit` (1–100, default 25) and `cursor` (opaque base64 JSON), and respond with `{ items, nextCursor? }`.
- **BE-API-4** MUST serve images with these headers:
  - `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; sandbox`
  - `X-Content-Type-Options: nosniff`
  - `Cache-Control: private, max-age=300`
  - `ETag` set to the hash
- **BE-API-5** MUST read a record's markdown (`GET /records/:kind/:ns/:name/body`) only from the file the catalog itself says manages the entity: the `backstage.io/managed-by-location` annotation. The `decisions.backstage.io/source-location` annotation MUST be equal to it, otherwise the answer is 404 and nothing is read. An entity from another source can write any annotation it likes, but the catalog sets `managed-by-location` to where the entity really came from, so an entity cannot make the backend read a file it does not own with the organisation's credentials.

- **BE-VIS-1** MUST show a caller a record or a component in a metrics list only when the catalog shows it to that caller. The check is `getEntitiesByRefs` with the caller's own credentials, so it follows whatever catalog permissions the organisation has set. A service caller is trusted with what it already reads.
- **BE-VIS-2** MUST apply BE-VIS-1 to every list of records, to the counts of items considered in the attention lists, and to the single-record routes (health, engagement, links), which answer 404 for a record the caller cannot see, the same as for one that does not exist. The metrics are still computed once for everybody; the figures per organisation (counts, averages, coverage) are aggregates and MAY include records the caller cannot see.
- **BE-VIS-3** MUST remember a caller's answers for at most one minute, per caller and never shared, for at most 200 callers at once (the oldest is forgotten first), and ask the catalog in chunks of at most 500 refs.
- **BE-VIS-4** MUST fail the request when the catalog check fails. It MUST NOT answer with everything.

### Routes

| Method            | Path                                                         | Permission                     | Input                                                    | Output                                                                        |
| ----------------- | ------------------------------------------------------------ | ------------------------------ | -------------------------------------------------------- | ----------------------------------------------------------------------------- |
| GET               | `/health`                                                    | none                           | none                                                     | `{status:'ok'}`                                                               |
| GET               | `/lifecycles`                                                | auth                           | `kind?`                                                  | `Lifecycle[]`                                                                 |
| POST, PUT, DELETE | `/lifecycles[/:id]`                                          | lifecycle.manage               | `Lifecycle`                                              | 201 / 200 / 204                                                               |
| GET               | `/findings`                                                  | auth                           | none                                                     | `{ items: FindingDefinition[], fallback }`                                    |
| GET               | `/about`                                                     | auth                           | none                                                     | `{ dataSource: 'demo' \| 'scm' \| 'mixed' }`                                  |
| GET               | `/scm-usage`                                                 | auth                           | none                                                     | `{ hosts: HostUsage[], updatedAt?: string }`                                  |
| POST              | `/internal/scm-usage`                                        | service                        | `HostUsage[]` (at most 20)                               | `204`                                                                         |
| GET               | `/metrics/scoring`                                           | metrics.read                   | none                                                     | `{ total: 100, items: ScoringItem[] }`                                        |
| GET               | `/templates`                                                 | auth                           | `kind?`                                                  | `TemplateDefinition[]` (≤200)                                                 |
| POST, PUT, DELETE | `/templates[/:id]`                                           | template.manage                | `TemplateDefinition`                                     | 201 / 200 / 204                                                               |
| GET               | `/templates/:id/render`                                      | auth                           | `title, owner, status`                                   | `{ markdown }`                                                                |
| GET               | `/org-units`                                                 | auth                           | none                                                     | `OrgUnit[]`, read from the org-units plugin (ADR024); empty when it is absent |
| GET, POST, DELETE | `/org-units/:id/rules[/:ruleId]`                             | org.manage for writes          | `{kind,value,priority}`                                  |                                                                               |
| GET               | `/settings/resolve`                                          | auth                           | `repo, path?, kind`                                      | `ResolvedSettings`                                                            |
| GET               | `/records/next-number`                                       | record.create                  | `repo, scope, kind`                                      | `{ number }`                                                                  |
| POST              | `/records/pr`                                                | record.create                  | `AuthoringRequest`                                       | `{ prs: OpenPullRequestResult[] }`                                            |
| GET, POST         | `/drafts`                                                    | auth / record.create           | page / draft                                             |                                                                               |
| GET, PUT, DELETE  | `/drafts/:id`                                                | owner or draft.read            |                                                          |                                                                               |
| POST              | `/drafts/:id/export`                                         | record.create                  | none                                                     | `{ prs }`                                                                     |
| GET               | `/records/:kind/:ns/:name/activity`                          | AccessService                  | none                                                     | `{ prs, commits:{count,lastAt}, branches }`                                   |
| GET               | `/records/:kind/:ns/:name/status-history`                    | AccessService                  | page                                                     | `{ items:{status,category,observedAt}[] }`                                    |
| GET               | `/records/:kind/:ns/:name/warnings`                          | AccessService                  | none                                                     | `{ items:{code,detail,lastSeen}[] }`                                          |
| GET               | `/records/:kind/:ns/:name/diagrams/:index.svg` (or `.png`)   | AccessService                  | none                                                     | image (BE-API-4)                                                              |
| GET               | `/records/:kind/:ns/:name/assets`                            | AccessService                  | `path`                                                   | image (BE-API-4)                                                              |
| GET               | `/records/:kind/:ns/:name/publish`                           | AccessService                  | none                                                     | `publish_state[]`                                                             |
| GET               | `/publish/targets`                                           | record.publish                 | none                                                     | publishers and org units (BE-PUB-6)                                           |
| POST              | `/publish/:target`                                           | record.publish + AccessService | none                                                     | `{ results }` (BE-PUB-5, 20)                                                  |
| POST              | `/records/:kind/:ns/:name/publish/:target`                   | record.publish + AccessService | none                                                     | `PublishResult`                                                               |
| GET               | `/metrics/dashboard`, `/metrics/health`, `/metrics/adoption` | metrics.read                   | `unit, includeSubOrgs, from, to[, issue, cursor, limit]` | SPEC-09                                                                       |
| GET               | `/integrations/status`                                       | admin                          | none                                                     | posture, never secrets                                                        |
| POST              | `/integrations/scan`                                         | admin                          | `{ repoKey? }`                                           | 202                                                                           |
| POST              | `/integrations/:target/test`                                 | admin                          | none                                                     | `{ ok, message }`                                                             |
| GET, POST, DELETE | `/saved-searches[/:id]`                                      | auth                           | `{ name, query, shared }`                                |                                                                               |

### Tests

- [ ] **T-BE-API-1** for every route: 401 without credentials, 403 without the permission, 400 on bad input, the happy path, and pagination where applicable (BE-API-1 … BE-API-3)
- [x] **T-BE-PLUG-4** configured lifecycles and templates are served next to the built-in ones, with the configured default; invalid configuration stops startup (BE-CFG-4)
- [ ] **T-BE-VIS-1** the caller's own credentials are used, a service caller is trusted, and nothing is asked of the catalog for it (BE-VIS-1)
- [ ] **T-BE-VIS-2** a large set is asked in chunks (BE-VIS-3)
- [ ] **T-BE-VIS-3** answers are remembered for a short time, per caller, bounded, and asked again after that (BE-VIS-3)
- [ ] **T-BE-VIS-4** a catalog failure fails the call (BE-VIS-4)
- [ ] **T-BE-VIS-5** every list of records, the considered counts and the single-record routes leave out what the catalog hides, and the plugin does this end to end (BE-VIS-1, BE-VIS-2)
- [ ] **T-BE-API-5** a body is read from the managed-by location; an entity whose source-location differs from it, or that has no managed-by location, is 404 and the reader is not called (BE-API-5)
- [ ] **T-BE-API-2** image headers, and `/assets` traversal rejection (BE-API-4, BE-DIA-4)

## 6. Webhooks

### Rules

- **BE-HOOK-1** MUST mount `/webhooks/:scm` with `httpRouter.addAuthPolicy({ path: '/webhooks', allow: 'unauthenticated' })`.
- **BE-HOOK-2** MUST read the raw body with `express.raw({ type: '*/*', limit: '1mb' })`. A larger body → 413, which is counted.
- **BE-HOOK-3** MUST verify the request with `provider.verifyWebhook(req, secrets)`, supporting two secrets for rotation. Failure → 401 and a warn log without the body.
- **BE-HOOK-4** MUST de-duplicate on `deliveryId` (insert-or-ignore). A duplicate → 200 `{ duplicate: true }`. Otherwise publish `toRepoEvent(...)` on topic = SCM type and return 202.
- **BE-HOOK-5** MUST NOT trust payload content beyond the repo identity and the changed paths.

### Tests

- [ ] **T-BE-HOOK-1** for each SCM: valid, bad signature, missing signature, second secret, replay, oversize, irrelevant event (BE-HOOK-1 … BE-HOOK-5)

## 7. Auditing

### Rules

- **BE-AUD-1** MUST emit an auditor event for each of these actions:
  - `org-unit-change`
  - `template-change`
  - `lifecycle-change`
  - `draft-change`
  - `record-pr-open`
  - `record-publish`
  - `integration-scan`
  - `diagram-upload`
  - `webhook-rejected` (aggregated per minute)
- **BE-AUD-2** MUST NOT put file contents or secrets in audit metadata.

## 8. Configuration tree

### Interface

```yaml
decisionRecords:
  catalog: { namespace: default }
  schedule: { frequency: { minutes: 30 } }
  discovery:
    concurrency: 8
    repos: ['https://github.com/acme/architecture']
    exclude: ['github.com/acme/archive-*']
    targets:
      - { kind: github-org, host: github.com, org: acme, topics: [] }
      - { kind: gitlab-group, host: gitlab.acme.io, group: fintech, includeSubgroups: true }
      - { kind: bitbucket-workspace, host: bitbucket.org, workspace: data }
      - { kind: azure-project, host: dev.azure.com, organization: acme, project: consumer }
  findings: # BE-CFG-FIND: text for parser finding codes (COM-FIND-2)
    NO_NUMBER: { label: Missing ADR number, fix: 'Name the file ADR-001-title.md' }
  defaults:
    authoring: { mode: pr, target: ask }
    templates: { ADR: madr-4-full, RFC: rfc-rust }
    lifecycles: { ADR: adr-default, RFC: rfc-default }
    templateLifecycles: { }                    # optional: template id to lifecycle id (COM-REG-6), e.g. gareth-morgan: acme-arb
  lifecycles:                                  # extra lifecycles, ADR018
    - id: acme-arb
      kind: ADR
      title: Architecture Review Board
      initial: proposed
      statuses:
        - { id: proposed, label: Proposed, category: open }
        - { id: trial, label: In trial, category: open, synonyms: [pilot] }
        - { id: ratified, label: Ratified by ARB, category: accepted, synonyms: [approved by arb] }
        - { id: on-hold, label: On hold, category: rejected, synonyms: [parked] }
        - { id: retired, label: Retired, category: retired }
        - { id: superseded, label: Superseded, category: superseded }
      transitions: { proposed: [trial, ratified, on-hold], trial: [ratified, on-hold], ratified: [retired, superseded] }
  templates: []                                # extra templates (TemplateDefinition)
  authoring:
    allowedRepos: ['github.com/acme/architecture']
    onBehalfOf: true          # default on GitHub (ADR021)
    github: { app: { appId: 2, privateKey: ${GH_AUTHOR_KEY} } }   # optional dedicated authoring App; @visibility secret
  # Reader credentials and webhook secrets come from Backstage's `integrations:` config (ADR021).
  privacy: { identitySalt: ${DECISIONS_ID_SALT}, retentionDays: 400, showLogins: true }   # salt REQUIRED, secret; showLogins: ADR026
  taxonomy: { tags: [security, events, database] }
  diagrams:
    client: { disabled: [] }                   # tier-1 types to skip, e.g. [vega, wavedrom]
    allowPublicRenderer: false                 # read by the optional renderer module only
    renderers:                                 # optional module only (ADR019 tier 2)
      - { id: kroki, url: 'http://kroki.backstage.svc:8000' }
  publishers: { confluence: {} }               # SPEC-06 §1
  metrics: { staleProposalDays: 30, healthTarget: 80, weights: {} }   # SPEC-09 §1
  dev:
    localRepos: { enabled: false, root: ./fixtures/repos }     # SPEC-05 §6; ignored when NODE_ENV=production
```

### Rules

- **BE-CFG-1** MUST validate this tree with zod at startup, and fail fast when `privacy.identitySalt` is missing.
- **BE-CFG-2** MUST log `PAT credentials are discouraged in production (ADR014)` once at startup when `NODE_ENV=production` and any identity uses a classic token.
- **BE-AUTH-NAME** MUST write a new record to the template's `naming.directory` with a file name from its `naming.pattern`, and derive the branch and the record id from that name.
- **BE-CFG-4** MUST build its lifecycle and template registries with `registriesFromConfig` (COM-REG-1 … 3) and use the same registries for the REST API and for authoring.
- **BE-CFG-3** MUST declare every key in `config.d.ts`, with `@visibility secret` on credentials and salts.
- **BE-ABOUT-1** MUST answer `GET /about` with where the figures come from: `demo` when `dev.localRepos.enabled` is true and no repository is listed under `dev.localRepos.live`, `mixed` when some are, and `scm` otherwise (SCM-LOC-6).
- **BE-USAGE-1** MUST accept the catalog module's API usage on `POST /internal/scm-usage` from service principals only, validate it (at most 20 hosts, non-negative integers, ISO times, no other fields kept), and keep the latest snapshot in memory; `GET /scm-usage` returns it with the time it was received. It is empty until the first scan and after a restart, and the next scan fills it again.

## Additional coverage tests

These tests cover MUST rules that the area test lists above do not.

- [ ] **T-BE-COV-1** plugin id is `decision-records` (startTestBackend mounts routes under `/api/decision-records`) (covers BE-PLUG-1)
- [ ] **T-BE-COV-2** a template, lifecycle, publisher and renderer registered by a test module are visible through the API (covers BE-PLUG-2)
- [ ] **T-BE-COV-3** startTestBackend with mockServices for every listed dependency starts without error (covers BE-PLUG-3)
- [ ] **T-BE-COV-4** `permissionsRegistry.addPermissions` is called with `decisionRecordsPermissions` (covers BE-PLUG-4)
- [ ] **T-BE-COV-5** inserted rows have UTC timestamps and uuid ids generated in code (covers BE-DB-2)
- [ ] **T-BE-COV-6** a schema test asserts no column is named like `*token*`, `*secret*`, `*email*`, `*body*` (except `drafts.markdown`) (covers BE-DB-3)
- [ ] **T-BE-COV-7** `getLifecycles()`/`getTemplates()` include built-ins, extension-point and config entries (covers BE-STORE-2)
- [ ] **T-BE-COV-8** POST /templates without `template.manage` → 403 (covers BE-TPL-3)
- [ ] **T-BE-COV-9** another user GET /drafts/:id → 404; with `draft.read` → 200 (covers BE-DRAFT-1)
- [ ] **T-BE-COV-10** export opens a PR through a fake provider and stores `exported_pr_url` (covers BE-DRAFT-2)
- [ ] **T-BE-COV-11** branch and path naming for a 60-char title (covers BE-AUTH-6)
- [ ] **T-BE-COV-12** PR body contains requester ref, record link, checklist; commit message ends with Co-authored-by trailer (covers BE-AUTH-8)
- [ ] **T-BE-COV-13** auditor mock receives `record-pr-open` with repoKey, prUrl, kind (covers BE-AUTH-9)
- [ ] **T-BE-COV-14** metrics routes never call compute functions (spy) when a snapshot exists (covers BE-MET-1)
- [ ] **T-BE-COV-15** daily job registered at 02:00 UTC with scope global and writes one snapshot per unit plus `__all__` (covers BE-MET-2)
- [ ] **T-BE-COV-16** two concurrent requests with no snapshot compute once (lock) (covers BE-MET-3)
- [ ] **T-BE-COV-17** issue list omits records from repos AccessService denies (covers BE-MET-4)
- [ ] **T-BE-COV-18** requesting a mermaid diagram image → 400 "rendered client-side" (covers BE-DIA-5)
- [ ] **T-BE-COV-19** each listed action emits exactly one auditor event with the documented id (covers BE-AUD-1)
- [ ] **T-BE-COV-20** audit metadata snapshot contains no file content and no configured secret (covers BE-AUD-2)
- [ ] **T-BE-COV-21** missing `privacy.identitySalt` → startup error naming the key (covers BE-CFG-1)
- [ ] **T-BE-COV-22** production + classic token → one warn log with the documented text (covers BE-CFG-2)
- [ ] **T-BE-COV-23** `config.d.ts` passes `backstage-cli config:check` and secrets carry `@visibility secret` (covers BE-CFG-3)
- [ ] **T-BE-ABOUT-1** `/about` says `demo`, `mixed` or `scm` as the settings say (BE-ABOUT-1)
- [ ] **T-BE-USAGE-1** a service can post usage and a user can read it; a user cannot post; bad bodies are refused; unknown fields are dropped; empty before the first post (BE-USAGE-1)

## Done when

- [ ] Every T-BE test passes with 100% coverage, on both PostgreSQL and SQLite.
- [ ] The API report has no warnings.
- [ ] The dev backend starts with `app-config.yaml` and no secrets other than the salt and the local fixture configuration.
