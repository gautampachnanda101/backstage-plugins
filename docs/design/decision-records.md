---
id: decision-records-design
title: Decision Records (ADR & RFC) — Design
description: Overall design of the decision-records plugin suite. Individual decisions live in ../architecture-decisions.
---

> Each decision summarised here has a record in [architecture-decisions](../architecture-decisions/).

# Decision Records (ADR & RFC) — Design

## Context

Teams record architecture decisions (ADRs) and proposals (RFCs) in scattered repos, with different templates and no org-wide view. This project is an **open-source Backstage plugin suite**, published to npm from this repository under the `@gpachnanda` scope (ADR025). It:

- makes **ADR** and **RFC** first-class catalog kinds, related to Components, Systems, Domains, APIs, Groups and to each other;
- supports every template on adr.github.io/adr-templates, plus custom templates;
- auto-scans repos on GitHub, GitLab, Bitbucket and Azure DevOps;
- models an org → sub-org hierarchy, managed from the UI or YAML;
- supports three authoring modes (readonly / PR / Backstage DB); **repo YAML overrides** the org and global defaults;
- supports tags and labels, search, a dashboard, health metrics and adoption metrics;
- **publishes to Confluence**, both by automatic sync and with a manual button, through a pluggable publisher extension point.

**Relation to the existing `workspaces/adr`** (`@backstage-community/plugin-adr*`): that plugin is read-only, MADR-only, has no RFCs, templates, authoring, orgs or metrics, and is attached to entities by annotation. This suite is **a separate set of packages** that interoperates with it:

- it honors the `backstage.io/adr-location` annotation as a scan source;
- it ships a migration guide;
- the README explains why it is separate (catalog kinds, RFCs, authoring, metrics, publishing).

This repository follows the community-plugins layout (changesets, API reports, a dev app), so a later proposal to community-plugins stays possible (ADR025 §7).

## Community-plugins conventions to follow

- Workspace layout as produced by `yarn create-workspace`:
  - root `package.json` named `@internal/decision-records`, `private`
  - root files: `backstage.json`, `bcp.json`, `app-config.yaml`, `.changeset/`, `plugins/`, `packages/` (dev app)
  - root scripts: `new` = `backstage-cli new --scope @gpachnanda`, `build:api-reports`, `build:knip-reports`, `dev`, `lint`, `test`, `fix`
- Package names follow the `@gpachnanda/plugin-decision-records*` pattern (naming per ADR-011).
- Apache-2.0 license; yarn; prettier; each plugin has its own README.
- Each plugin has a `dev/index.ts` standalone runner. The workspace `yarn dev` runs the full app.
- Clean API reports with **no warnings** (`yarn build:api-reports`), and knip reports.
- A changeset on every change; DCO `Signed-off-by` on every commit.
- `engines.node: "22 || 24"`. The local Node is v26, so add an `.nvmrc` pinned to 24 for local work.
- **New backend system** is required. **New frontend system** is primary (`/alpha` export), with legacy exports kept for older apps, the same as the existing adr plugin.
- **Pre-PR process**: open a "new plugin" proposal issue → 14-day feedback window → SIG decision → request org membership → add CODEOWNERS.

## Workspace layout

```text
decision-records/                       (this repo root)
  packages/app, packages/backend        # dev/demo Backstage app wiring everything
  plugins/
    decision-records-common/                       # kinds, schemas, templates, parser, permissions (isomorphic)
    decision-records-node/                         # extension points: templates, scanners, publishers, settings resolver
    decision-records-backend/                      # REST API, DB, authoring, orgs, metrics, publish orchestration
    catalog-backend-module-decision-records/       # ADR/RFC entity provider + processor + org Group provider
    search-backend-module-decision-records/        # search collator
    scaffolder-backend-module-decision-records/    # decision-records:render / :next-number actions + PR templates
    decision-records-backend-module-confluence/    # Confluence publisher
    decision-records/                              # frontend plugin
  fixtures/repos/                       # sample repos per template, RFCs, multi-org, broken links
  docs/                                 # config reference, migration-from-plugin-adr, proposal draft
```

Each plugin is published as `@gpachnanda/plugin-<dir>`. Backend modules use the `-backend-module-` naming.

## 1. Domain model (`decision-records-common`)

**Kinds**: `apiVersion: decisions.backstage.io/v1alpha1`, `kind: ADR` and `kind: RFC`.

```yaml
metadata:
  {
    name: payments-adr-0007,
    title,
    tags: [...],
    labels: { ... },
    annotations:
      {
        decisions.backstage.io/source-location,
        decisions.backstage.io/template: madr-full,
        decisions.backstage.io/confluence-page-id,
      },
  }
spec:
  number: 7
  status:
    accepted # status id from the record's lifecycle (ADR018); statusCategory: open|accepted|rejected|retired|superseded
    # lifecycles are configurable per org / scope; defaults: adr-default, rfc-default
  owner: group:default/payments-team
  org: group:default/fintech
  date: 2026-11-01
  reviewBy: 2027-11-01
  deciders / consulted / informed: [user:...]
  supersedes: [adr:payments-adr-0003]
  relatesTo: [rfc:..., adr:...]
  decisionFor: [component:..., system:..., domain:..., api:..., resource:...]
  implementsRfc: rfc:platform-rfc-0012 # ADR only
  completeness: 0.86 # computed at parse time
```

**Relations**, emitted in both directions: `ownedBy/ownerOf`, `supersedes/supersededBy`, `decisionFor/hasDecision`, `relatesTo`, `implements/implementedBy`, `partOfOrg/hasRecord`. Links may cross orgs.

**Tags and labels**: `metadata.tags` and `metadata.labels`. An optional controlled vocabulary in `decisionRecords.taxonomy` triggers a processor warning for unknown values.

**Templates** (`TemplateDefinition`): `id`, `kind`, markdown skeleton, frontmatter JSON Schema, sections (each with required flag and aliases), detector. Built-ins:

- MADR 4: full (annotated / bare) and minimal (annotated / bare)
- Nygard
- Y-Statement: short / long
- ISO/IEC/IEEE 42010
- Extended pack: Tyree–Akerman, Merson, Alexandrian, Business Case, Planguage, EdgeX, Gareth Morgan, GIG Cymru NHS Wales, Important Technical Decisions (ITD), arc42 (an example of each of the last five is in `examples/decision-formats`)
- RFC: Rust-style, generic design doc

**Parser**: gray-matter plus remark/mdast. It reads status from frontmatter or from a `## Status` section, so MADR 2/3/4, Nygard, adr-tools and log4brains files all parse. It also detects the template, extracts links and computes completeness. It is compatible with what the existing plugin-adr reads.

**Permissions**: `decisionRecords.record.create|update|publish`, `decisionRecords.template.manage`, `decisionRecords.org.manage`.

## 2. Repo config & precedence

An optional `.backstage/decisions.yaml` at the repo root:

```yaml
records:
  - { kind: ADR, path: docs/adr, template: madr-full, numbering: sequential }
  - { kind: RFC, path: rfcs }
authoring: pr # readonly | pr | db
owner: group:payments-team
org: group:fintech
tags: [payments]
publish:
  confluence: { enabled: true, space: PAY, parentPageId: '12345', mode: auto } # auto | manual
```

**Precedence**: repo YAML > org-unit settings (DB / admin UI) > `app-config` `decisionRecords.defaults`.

`resolveRepoSettings()` lives in `decision-records-node`. The scanner, the authoring flow and the publishers all use it.

## 2b. Repository topologies (ADR013)

Records can live in a central architecture repo, in per-service repos, or in both (hybrid).

- `records[]` scopes in repo YAML map path globs to `org`, `owner`, `decisionFor`, `tags`, `numberingScope` and `template`.
- Per-record precedence, highest first: frontmatter > most specific scope > repo YAML > org unit > app-config.
- Numbers are unique per scope. Entity names include the repo and scope. An optional frontmatter `id` is a global key used for de-duplication.
- In a hybrid setup, a record mirrored in two places becomes one entity, sourced from its canonical file. The other location is kept in `spec.mirrors`.
- Each org can set where the wizard writes new records: `authoring.target: central | component | ask`.

## 3. Discovery / auto-scan (`catalog-backend-module-decision-records`)

**`DecisionRecordEntityProvider`** runs on a scheduler (full and delta mutations). It finds repos from four sources:

1. repos already in the catalog, via the `backstage.io/source-location` annotation;
2. the legacy `backstage.io/adr-location` annotation, for interop with plugin-adr;
3. org-wide discovery: GitHub orgs, GitLab groups, Bitbucket workspaces/projects, Azure DevOps projects (credentials come from `@backstage/integration`);
4. explicit repo lists in app-config.

**How scanning works**:

- Files are read with `UrlReaderService.search()`.
- A per-repo ETag/SHA is cached, and unchanged repos are skipped.
- Push webhooks from all four SCMs arrive through events-backend modules and trigger a delta scan.
- DB-mode records are emitted by the same provider.

**`DecisionRecordProcessor`** validates records, resolves refs and emits relations. Broken refs produce warnings.

**`OrgEntityProvider`** emits `Group` entities with type `org`, `sub-org` or `team`, plus `parent` and `children`, for org units created in the UI. If a YAML Group exists with the same name, the YAML one wins.

**Repo → org mapping**, first match wins: repo YAML → the owning Component's group ancestry → mapping rules in app-config.

## 4. Backend (`decision-records-backend`, `/api/decision-records`)

**DB** (knex migrations): `org_units`, `templates`, `records` (DB mode), `repo_scan_state`, `status_history`, `metric_snapshots`, `publish_state` (target, external id, content hash, last result).

**APIs**:

- templates: CRUD and render
- org units: CRUD and move
- records: create and update, depending on the authoring mode:
  - `readonly` → 403
  - `pr` → PR via the provider API on GitHub, GitLab, Bitbucket or Azure
  - `db` → DB write, then a provider refresh; also offers "export to git" as a PR
- `next-number`
- metrics: dashboard, health and adoption, filtered by `org`, `includeSubOrgs`, `from` and `to`
- publish: `POST /records/:ref/publish/:target` for manual publishing, `GET` for publish status

**Status history**: each scan diffs record statuses against the previous scan, which gives time-to-decision.

**Daily job**: computes metric snapshots per org unit, rolled up through sub-orgs.

**Extension points** (in `-node`):

- `templatesExtensionPoint`
- `scannerExtensionPoint`, for extra SCM or file sources
- `publisherExtensionPoint` with `interface DecisionRecordPublisher { id; publish(record, settings); unpublish?(record) }`

## 5. Confluence publisher (`decision-records-backend-module-confluence`)

- **Config**: `decisionRecords.publishers.confluence`: `baseUrl`, auth (Cloud email+API token, or Data Center PAT), default space, page-tree template, mode.
- **Auto mode**: the orchestrator subscribes to record changes (catalog entity updates through the events service). When a record's resolved settings enable Confluence in `auto` mode, it is upserted.
- **Manual mode**: a "Publish to Confluence" button on the record page (permission `decisionRecords.record.publish`). The button is shown even when auto mode is on.
- **Page tree**: `Space > Org > Sub-org > Repo > ADR-0007 Title`, with parent pages created as needed.
- **Rendering**: markdown is converted to Confluence storage format. The page carries a status lozenge, a metadata table, labels (from tags), a backlink to Backstage and a "source of truth" banner.
- **Idempotency**: `publish_state` stores the page id and content hash. Unchanged content is skipped. Pages of superseded or deleted records are updated with a banner, never deleted.
- Retries use backoff. Failures appear in the health metrics and on the record page.

## 5b. Git as source of truth & secure Git activity integration

- **Git is canonical.** In `db` mode a record is only a _draft staging area_: it is labelled "Draft – not yet in git" until it has been exported as a PR. Catalog entities for `db` drafts carry `spec.lifecycle: draft`. Accepted status only ever comes from git.
- **`GitActivityProvider`** has one implementation per SCM (GitHub, GitLab, Bitbucket, Azure), registered through `scannerExtensionPoint`. For each repo's record paths it collects:
  - commits touching each record: authors, revision count, first and last change
  - **PRs** touching record paths: open, merged and closed; opened, merged and first-review times; reviewers; approvals
  - **branches** with unmerged record changes, plus branch age
  - **PR comments and review threads**: count, unique participants, resolved vs open threads
- It also links each PR to its record by file path, and infers RFC `review` / `fcp` status from open-PR state when the frontmatter doesn't set it.
- **Storage**: `git_activity` and `pr_activity` tables, updated incrementally with `since` cursors per repo. Webhooks drive these updates: push, pull_request, pull_request_review and comment events.
- **Derived metrics**, added to health and adoption:
  - time from PR open to merge (time-to-decision)
  - review depth (comments and participants per record)
  - number of open proposals in flight
  - stale branches and PRs
  - number of decisions merged without review
  - reviewer diversity across orgs
  - contributor counts per org
- **Security**:
  - **Auth**: GitHub App installation tokens are preferred (short-lived, per-installation). GitLab, Bitbucket and Azure use project/group access tokens or OAuth apps. No personal tokens in the default docs.
  - **Least-privilege scopes**: read-only (contents, pull requests, metadata) unless an org enables `pr` authoring, which adds contents/pull-request write.
  - **Secrets**: provided only through Backstage config env substitution or a secret store; never stored in the DB and never sent to the frontend.
  - **Webhooks**: HMAC/token signature verification for all four SCMs, replay protection through delivery-id dedupe, and rejection of unsigned events.
  - **Access control**: every read API is filtered by the permission framework and catalog visibility. A user only sees metrics for repos and records they can see.
  - **Data minimization**: identities are stored as catalog `user:` refs when resolvable, or as hashed SCM logins otherwise. No emails are stored, and comment bodies are not stored (counts and metadata only). Retention is configurable.
  - **Robustness**: rate-limit-aware clients with backoff, plus an audit log of authoring and publish actions through the Backstage `auditor` service.

## 5c. Enterprise security (ADR014, ADR015)

Security for both SCM and Confluence is specified in [security.md](security.md): short-lived scoped credentials, separate reader and author identities, PR-only writes, repo-visibility mirroring, verified webhooks, sanitised rendering, a Confluence space allowlist, no publishing of private records by default, page restrictions that fail closed, drift detection, and a full audit trail.

## 5d. Diagrams in records (ADR016, amended by ADR019)

Diagrams render **without any external product** by default:

- repo images, `.drawio.svg` and `.excalidraw.svg` are served from git;
- Mermaid, **PlantUML/C4** (official `@plantuml/core`, stdlib bundled), **LikeC4** (`@likec4/language-services` → Mermaid or PlantUML), Graphviz, Nomnoml, WaveDrom, Vega and raw Excalidraw render in the browser, each lazy-loaded;
- Structurizr and raw draw.io are experimental;
- D2 and BPMN sit behind a license gate in optional modules;
- only Ditaa needs the optional self-hosted renderer module.

All SVG goes through one DOMPurify policy. Confluence gets images from repo files, Node renders and browser-assisted uploads, and falls back to source plus a link.

## 6. Metrics

**Health** is computed per record and rolled up per repo and org. It checks:

- completeness
- records stuck in proposed or draft longer than N days
- `reviewBy` date passed
- missing owner
- broken links
- superseded records with no successor
- duplicate numbers or numbering gaps
- parse errors
- no `decisionFor` link
- publish failures

These combine into a score from 0 to 100.

**Adoption** is computed per org with sub-org rollup:

- % of Components/Systems with at least one ADR
- % of scanned repos that contain records
- records created per month
- active authors and deciders
- median time to decision
- RFC→ADR conversion rate
- template mix
- status distribution
- cross-org link matrix

## 7. Search (`search-backend-module-decision-records`)

- The collator indexes document types `adr` and `rfc`: title, body, status, tags, labels, org path, owner, template and links.
- The frontend provides a result list item and filters.
- It works with Lunr, Postgres and Elasticsearch.

## 8. Frontend (`decision-records`)

UI mockups (Design Component sources) are in [mockups/](mockups/): `Main` (Explore), `RecordPage`, `Dashboard`, `Wizard`, `Orgs`, `Integrations` and `Search` (search page plus ⌘K modal). Sample data in the mockups is fixture data.

**`/decisions` page**, with tabs:

- **Explore**: faceted table on kind, status, org tree, tag, label, template, date and owner
- **Dashboard**
- **Health**
- **Adoption**
- **Templates**: browse, preview, create custom templates
- **Orgs**: admin tree editor with drag-to-reparent

**ADR/RFC entity page** shows:

- the rendered markdown and a metadata sidebar
- a status timeline
- the supersession chain
- a relations graph (`@backstage/plugin-catalog-graph`)
- a health card and the publish status
- Edit and Publish actions, depending on the authoring mode

**Entity cards**: `EntityDecisionsCard` for Components, Systems and APIs; `GroupDecisionsOverviewCard` on Group pages, with an org/sub-org rollup.

**New record wizard**: kind/template → schema-driven form → entity linking → live preview → submit (PR link or saved record).

## 9. Dev app & fixtures

- `app-config.yaml` uses a `file:` integration over `fixtures/repos`, so the demo needs no tokens. There is one fixture repo per template, plus multi-org RFCs and broken links.
- A Confluence mock server (msw) is used in tests.
- `app-config.local.yaml.example` covers the four SCMs and Confluence.

## Milestones

1. Scaffold the workspace with community conventions: `.nvmrc` 24, changesets, api-reports, knip, CI. Build `decision-records-common` (kinds, parser, all built-in templates) with tests. Draft `docs/proposal.md` in case a community-plugins proposal is made later (ADR025 §7).
2. Catalog module: provider, processor and org provider, plus fixtures. Result: ADR/RFC entities appear in the catalog.
3. Backend: DB, org units, templates, status history, metrics jobs and APIs.
4. Frontend: entity page, cards, Explore, Orgs and Templates.
5. Authoring: the PR flow for the four SCMs, DB mode, export-to-git, and precedence rules.
6. Publisher extension point and the Confluence module (auto and manual).
7. Search, the dashboard, Health and Adoption, and webhooks.
8. Documentation: READMEs, config reference, migration guide from plugin-adr, screenshots. Then open the proposal issue.

## Verification

- From the workspace root: `yarn tsc && yarn lint && yarn test && yarn build:api-reports` (no warnings) and `yarn build:knip-reports`.
- Parser tests: one fixture per built-in template, asserting the detected template, status, links and completeness. Also, plugin-adr's MADR fixtures must parse.
- Backend tests use `@backstage/backend-test-utils` (`startTestBackend`, `TestDatabases` with SQLite and Postgres). They cover:
  - entities emitted from the fixtures
  - precedence resolution
  - the authoring-mode matrix
  - metrics rollup across sub-orgs
  - the Confluence publisher against msw: create, update, skip-unchanged, page-tree creation and retry
- Frontend tests use `@backstage/frontend-test-utils` for the cards, wizard, dashboard and publish button.
- End to end: run `yarn dev` and drive it with Playwright. Check that:
  - fixture ADRs and RFCs appear in the catalog and relations render;
  - an org or sub-org created in the UI becomes a Group;
  - search returns records;
  - dashboard numbers match the fixtures;
  - the wizard in DB mode creates a record;
  - manual publish hits the Confluence mock.

## Performance principles (ADR011)

- **Scanning**: incremental, using an ETag/SHA skip; concurrency bounded per SCM host; delta catalog mutations; driven by webhooks.
- **Parsing**: a single pass of pure functions, memoised by content hash.
- **Database**: indexed lookup columns, batched writes, cursor pagination everywhere, and daily pre-aggregated metric snapshots.
- **APIs**: metric endpoints read snapshots through the Backstage `cache` service with a short TTL. Every list endpoint takes `limit` and `cursor`.
- **Frontend**: lazy routes and charts, server-side filtering, and catalog queries that use `fields` projections.

## Accessibility (ADR017)

WCAG 2.2 AA is the hard floor and AAA is the target: 7:1 text contrast, 3 px focus rings, 44 px targets, and skip links. The graph, chart and diagram views each have list or table alternatives, plus forced-colors support. jest-axe and Playwright axe tests are part of the coverage gate, and a VPAT/ACR is published in docs.

## Search

The `search-backend-module-decision-records` collator indexes the `adr` and `rfc` types. Indexed fields: title, body, status, org path, tags, template, linked entities and **diagram label text** (ADR016). Results are permission-filtered (ADR014 §3). The frontend contributes a `DecisionSearchResultListItem`, decision facets in ten collapsible groups: kind & status; org & owner; template & tags; linked entity kind; source (location, SCM, repo); dates (updated, review overdue); git activity (open PR, merged without review, discussion volume); health band; diagrams (has diagrams, type, match diagram text); and Confluence publish state. Facet counts are computed server-side. The page also has active-filter chips, sort options, saved and shareable searches, and quick results in the ⌘K modal.

## Quality (ADR010)

TDD with Jest coverage thresholds set to 100% across the workspace.
