---
id: SPEC-11
title: Milestones and ordered task list
package: all
depends_on: [SPEC-00]
adrs: [ADR010, ADR025]
milestone: all
req_prefix: n/a
---

# SPEC-11 · Milestones and tasks

> **Summary:** This is the ordered list of small, independently verifiable tasks. Do them **in order**,
> one at a time, following the TDD loop (SPEC-00 §3). Tick each task only when its "Done when" holds and
> the full gate passes.

## How to read a task

```text
### M1-T3 · <title>
Spec:   the rule IDs this task implements
Tests:  the test IDs to write FIRST
Files:  where the code goes
Done when: observable result beyond "tests pass"
```

- If a task is blocked by a question, add the question to `QUESTIONS.md`, mark the task `[~] blocked: Q-n`, and move to the next task that the question does not block.

## M0 · Workspace foundation

- [ ] **M0-T1 · Package skeletons.** Spec: CNV-PKG-1 … CNV-PKG-4. Create the 7 packages with `yarn new`, then rename and move them per SPEC-00 §4. Each gets one placeholder test. Done when: the gate passes and `yarn build:api-reports` creates the 7 reports.
- [ ] **M0-T2 · Dev app.** Create `packages/app` (new frontend system) and `packages/backend`, with catalog, search (Lunr), permissions (allow-all policy in dev) and events wired in. Done when: `yarn dev` serves the Backstage home page.
- [ ] **M0-T3 · Docs lint and CI.** Spec: TST-CI-1 … TST-CI-4. Add `.github/workflows/ci.yml`. Done when: `yarn lint:docs` passes and the CI workflow file exists, covering every gate.
- [ ] **M0-T5 · Dependency guard.** Spec: CNV-DEP-5 … CNV-DEP-7, TST-CI-5. `scripts/check-deps.mjs` and `dependency-allowlist.json` already exist; wire them into CI. Done when: `yarn check:deps` passes and fails on a test package that adds a GPL dependency.
- [ ] **M0-T4 · Fixtures skeleton.** Spec: TST-FIX-1 … TST-FIX-3. Create the fixture repo folders with at least 2 records each, plus the catalog fixture YAML. Done when: the files exist and `fixtures/README.md` describes each repo.

## M1 · Common library (SPEC-01)

- [ ] **M1-T1 · Kinds and annotations.** Spec: COM-KIND-1. Tests: a constants snapshot. Files: `kinds/constants.ts`.
- [ ] **M1-T2 · Lifecycle types, schema and registry.** Spec: COM-LIFE-1, COM-LIFE-2, COM-LIFE-7. Tests: T-COM-LIFE-1, -2, -5.
- [ ] **M1-T3 · Built-in lifecycles and `resolveStatus`.** Spec: COM-LIFE-3 … COM-LIFE-6, COM-LIFE-8. Tests: T-COM-LIFE-3, -4, -6.
- [ ] **M1-T4 · Entity types and schemas.** Spec: COM-ENT-1 … COM-ENT-4. Tests: T-COM-ENT-1 … -3.
- [ ] **M1-T5 · Relations.** Spec: COM-REL-1, COM-REL-2. Tests: pair completeness.
- [ ] **M1-T6 · Template registry and `renderSkeleton`.** Spec: COM-TPL-1, COM-TPL-2. Tests: T-COM-TPL-1, -2.
- [ ] **M1-T7 · Built-in templates (data).** Spec: COM-TPL-3. Tests: T-COM-TPL-3. Done when: all 15 templates are registered.
- [ ] **M1-T8 · Repo config.** Spec: COM-CFG-1 … COM-CFG-7. Tests: T-COM-CFG-1 … -7.
- [ ] **M1-T9 · Parser: frontmatter, title, number.** Spec: COM-PARSE-1 … COM-PARSE-7. Tests: T-COM-PARSE-4, -5, -6, -10.
- [ ] **M1-T10 · Parser: status.** Spec: COM-PARSE-8 … COM-PARSE-11. Tests: T-COM-PARSE-2, -3, -7.
- [ ] **M1-T11 · Parser: template detection and completeness.** Spec: COM-PARSE-12 … COM-PARSE-17. Tests: T-COM-PARSE-1, -12, and T-COM-TPL-4.
- [ ] **M1-T12 · Parser: links.** Spec: COM-PARSE-18 … COM-PARSE-20. Tests: T-COM-PARSE-9.
- [ ] **M1-T13 · Parser: diagrams and bodyText.** Spec: COM-PARSE-21 … COM-PARSE-27. Tests: T-COM-PARSE-8, -11.
- [ ] **M1-T14 · Entity naming.** Spec: COM-NAME-1 … COM-NAME-5. Tests: T-COM-NAME-1 … -3.
- [ ] **M1-T14a · SVG policy and renderer catalogue.** Spec: COM-SVG-1 … COM-SVG-3, COM-DIA-1, COM-PARSE-23a. Tests: T-COM-SVG-1, -2, T-COM-DIA-1.
- [ ] **M1-T15 · Permissions.** Spec: COM-PERM-1, COM-PERM-2.
- [ ] **M1-T16 · README and changeset.** Done when: the package README has one example each for lifecycles, templates, repo config and naming.

## M2 · Node library (SPEC-02)

- [ ] **M2-T1 · Repo refs.** Spec: NODE-REPO-1, NODE-REPO-2. Tests: T-NODE-REPO-1, -2.
- [ ] **M2-T2 · SCM interface, registry and contract suite.** Spec: NODE-SCM-1 … NODE-SCM-4. Tests: T-NODE-SCM-1 (write the suite plus a fake provider that passes it), T-NODE-SCM-2.
- [ ] **M2-T3 · Activity types and identity hash.** Spec: NODE-ACT-1 … NODE-ACT-3. Tests: T-NODE-ACT-1, -2.
- [ ] **M2-T4 · Publisher and renderer types, content hash.** Spec: NODE-PUB-1. Tests: T-NODE-PUB-1.
- [ ] **M2-T5 · `matchScope` and `resolveSettings`.** Spec: NODE-SET-1 … NODE-SET-10. Tests: T-NODE-SET-1 (at least 25 cases).
- [ ] **M2-T6 · Store ref and extension points.** Spec: NODE-EXT-1, NODE-EXT-2.
- [ ] **M2-T7 · Redaction, hashing and limits.** Spec: NODE-SEC-1, NODE-SEC-2. Tests: T-NODE-SEC-1.

## M3 · Catalog module and SCM providers (SPEC-03, SPEC-05)

- [ ] **M3-T1 · Local provider and `local://` UrlReader.** Spec: SCM-LOC-1 … SCM-LOC-5. Tests: T-SCM-LOC-1 … -3.
- [ ] **M3-T2 · Module wiring.** Spec: CAT-MOD-1 … CAT-MOD-4. Done when: the module loads in the dev backend.
- [ ] **M3-T3 · Discovery.** Spec: CAT-DISC-1 … CAT-DISC-6. Tests: T-CAT-DISC-1 … -4.
- [ ] **M3-T4 · Scheduling and queue.** Spec: CAT-SCHED-1 … CAT-SCHED-3. Tests: T-CAT-SCHED-1, -2.
- [ ] **M3-T5 · scanRepo.** Spec: CAT-SCAN-1 … CAT-SCAN-10, CAT-ORGMAP-1 … CAT-ORGMAP-3. Tests: T-CAT-SCAN-1 … -6, T-CAT-ORGMAP-1. Uses an in-memory fake store until M4.
- [ ] **M3-T6 · Entities and delta emission.** Spec: CAT-ENT-1 … CAT-ENT-6. Tests: T-CAT-ENT-1 … -5.
- [ ] **M3-T7 · Processor.** Spec: CAT-PROC-1 … CAT-PROC-8. Tests: T-CAT-PROC-1 … -6.
- [ ] **M3-T8 · Mirrors.** Spec: CAT-MIR-1 … CAT-MIR-4. Tests: T-CAT-MIR-1.
- [ ] **M3-T9 · Org entity provider.** Spec: CAT-ORG-1 … CAT-ORG-4. Tests: T-CAT-ORG-1 … -3.
- [ ] **M3-T10 · Events.** Spec: CAT-EVT-1 … CAT-EVT-4. Tests: T-CAT-EVT-1 … -3.
- [ ] **M3-T11 · GitHub provider.** (first release scope: GitHub only, ADR025) Spec: SCM-ALL-\*, SCM-GH-1 … SCM-GH-5. Tests: T-SCM-ALL-1 … -4, T-SCM-GH-1 … -5.
- [ ] **M3-T11a · GitHub live smoke test and `HostGate`.** Spec: SCM-ALL-4, SCM-ALL-5, SCM-ALL-13. Tests: T-SCM-ALL-2, -3, -7. Done when: `yarn test:live` reads a real repository, and the dev app shows real (not "Demo data") pull request figures for it.
- [ ] **M3-T12 · GitLab provider.** Spec: SCM-GL-1 … SCM-GL-4. Tests: T-SCM-GL-1 … -3.
- [ ] **M3-T13 · Bitbucket provider.** Spec: SCM-BB-1 … SCM-BB-4. Tests: T-SCM-BB-1, -2.
- [ ] **M3-T14 · Azure DevOps provider.** Spec: SCM-AZ-1 … SCM-AZ-4. Tests: T-SCM-AZ-1 … -3.
- [ ] **M3-T15 · Milestone check.** Done when: the dev app catalog lists the fixture ADRs and RFCs with relations visible in the catalog graph (SPEC-03 Done when).

## M4 · Backend (SPEC-04)

- [ ] **M4-T1 · Config schema.** Spec: BE-CFG-1 … BE-CFG-3.
- [ ] **M4-T2 · Migrations.** Spec: BE-DB-1 … BE-DB-3. Tests: T-BE-DB-1.
- [ ] **M4-T3 · Database class and store factory.** Spec: BE-STORE-1, BE-STORE-2. Tests: T-BE-DB-2. Then replace the M3 fake store with this one.
- [ ] **M4-T4 · Retention and erasure.** Spec: BE-DB-4, BE-DB-5. Tests: T-BE-DB-3.
- [ ] **M4-T5 · AccessService.** Spec: BE-ACC-1 … BE-ACC-5. Tests: T-BE-ACC-1.
- [ ] **M4-T6 · Org units.** Spec: BE-ORG-1 … BE-ORG-5. Tests: T-BE-ORG-1.
- [ ] **M4-T7 · Templates and lifecycles services.** Spec: BE-TPL-1 … BE-TPL-3, BE-LIFE-1 … BE-LIFE-3. Tests: T-BE-TPL-1, T-BE-LIFE-1.
- [ ] **M4-T8 · Drafts.** Spec: BE-DRAFT-1, BE-DRAFT-2.
- [ ] **M4-T9 · Authoring.** Spec: BE-AUTH-1 … BE-AUTH-9. Tests: T-BE-AUTH-1 … -7.
- [ ] **M4-T10 · Diagrams.** Spec: BE-DIA-1 … BE-DIA-5. Tests: T-BE-DIA-1 … -4.
- [ ] **M4-T11 · Router and routes.** Spec: BE-API-1 … BE-API-4, BE-PLUG-1 … BE-PLUG-4. Tests: T-BE-API-1, -2.
- [ ] **M4-T12 · Webhooks.** Spec: BE-HOOK-1 … BE-HOOK-5. Tests: T-BE-HOOK-1.
- [ ] **M4-T13 · Auditing.** Spec: BE-AUD-1, BE-AUD-2. Tests: assertions added to the existing route tests.

## M5 · Frontend core (SPEC-08)

- [ ] **M5-T1 · Plugin, routes and API client.** Spec: FE-EXT-1 … FE-EXT-4, FE-API-1 … FE-API-3. Tests: T-FE-API-1 … -3.
- [ ] **M5-T2 · Status display.** Spec: FE-STAT-1 … FE-STAT-3. Tests: T-FE-STAT-1, -2.
- [ ] **M5-T3 · Shell and Explore page.** Spec: FE-PAGE-1, FE-EXP-1 … FE-EXP-4. Tests: T-FE-PAGE-1 (Explore), T-FE-EXP-1.
- [ ] **M5-T4 · Record body and core diagrams.** Spec: FE-REC-1, FE-REC-2, FE-DIA-1 … FE-DIA-6, FE-DIA-8. Tests: T-FE-REC-1, T-FE-DIA-1 … -5, -7.
- [ ] **M5-T4a · PlantUML/C4 offline.** Spec: FE-DIA-7. Tests: T-FE-DIA-6. Done when: C4-PlantUML renders in the dev app with the network blocked.
- [ ] **M5-T4b · LikeC4 and Structurizr.** Spec: FE-DIA-9, FE-DIA-12. Tests: T-FE-DIA-8, -11.
- [ ] **M5-T4c · Browser-assisted upload.** Spec: FE-DIA-11, BE-DIA-7. Tests: T-FE-DIA-10, T-BE-DIA-6.
- [ ] **M5-T4d · Optional D2 and BPMN modules.** Spec: FE-DIA-10. Tests: T-FE-DIA-9.
- [ ] **M5-T5 · Record cards and timeline.** Spec: FE-REC-3, FE-REC-6, SPEC-09 MET-H-14 display.
- [ ] **M5-T6 · Relations view.** Spec: FE-REC-4. Tests: T-FE-REC-2.
- [ ] **M5-T7 · History, git activity contents and propose dialog.** Spec: FE-REC-5. Tests: T-FE-REC-3.
- [ ] **M5-T8 · Cards on other entities.** Spec: FE-CARD-1, FE-CARD-2.

## M6 · Metrics, dashboards, wizard, orgs and integrations

- [ ] **M6-T1 · Metrics config and health score.** Spec: MET-CFG-1, MET-H-1 … MET-H-14. Tests: T-MET-H-1, -2.
- [ ] **M6-T2 · Dashboard KPIs.** Spec: MET-D-1 … MET-D-10. Tests: T-MET-D-1, -2 (fixture world, TST-FIX-4).
- [ ] **M6-T3 · Adoption.** Spec: MET-A-1 … MET-A-3. Tests: T-MET-A-1.
- [ ] **M6-T4 · Snapshot job and benchmark.** Spec: MET-S-1 … MET-S-3, BE-MET-1 … BE-MET-4. Tests: T-MET-S-1, -2.
- [ ] **M6-T5 · Charts.** Spec: FE-CHART-1 … FE-CHART-4. Tests: T-FE-CHART-1, -2.
- [ ] **M6-T6 · Dashboard, Health and Adoption pages.** Spec: FE-DASH-1 … FE-DASH-4.
- [ ] **M6-T7 · Wizard.** Spec: FE-WIZ-1 … FE-WIZ-5. Tests: T-FE-WIZ-1.
- [ ] **M6-T8 · Orgs admin.** Spec: FE-ORG-1 … FE-ORG-4. Tests: T-FE-ORG-1.
- [ ] **M6-T9 · Templates and integrations page.** Spec: FE-INT-1 … FE-INT-3.

## M7 · Confluence (SPEC-06)

- [x] **M7-T1 · Config and module wiring.** Spec: CONF-CFG-1, CONF-CFG-2.
- [x] **M7-T2 · Storage renderer.** Spec: CONF-RND-1 … CONF-RND-6. Tests: T-CONF-RND-1 … -4.
- [x] **M7-T3 · Publish algorithm.** Spec: CONF-PUB-1 … CONF-PUB-11. Tests: T-CONF-PUB-1 … -8, T-CONF-API-1, -2.
- [x] **M7-T4 · Connection test.** Spec: CONF-TEST-1.
- [x] **M7-T6 · Optional tier-2 renderer module.** Spec: BE-RMOD-1 … BE-RMOD-4. Tests: T-BE-RMOD-1 … -3.
- [x] **M7-T5 · PublishService integration.** Spec: BE-PUB-1 … BE-PUB-7. Tests: T-BE-PUB-1 … -6.

## M8 · Search (SPEC-07)

- [x] **M8-T1 · Document and collator.** Spec: SRCH-DOC-1 … SRCH-DOC-3, SRCH-COL-1 … SRCH-COL-4. Tests: T-SRCH-COL-1 … -3.
- [x] **M8-T2 · Frontend search extensions.** Spec: SRCH-FE-1 … SRCH-FE-6. Tests: T-SRCH-FE-1 … -3.

## M9 · Hardening and release

- [ ] **M9-T0a · Scope and metadata.** Spec: CNV-PKG-2, CNV-PKG-5. Tests: T-TST-REL-5. Done when: every package, import, document and the spec use `@gpachnanda`, and `repository` fields point at this repository.
- [ ] **M9-T0b · Pack check.** Spec: TST-REL-5. Tests: T-TST-REL-1.
- [ ] **M9-T0c · Documentation checks.** Spec: TST-DOC-2, TST-DOC-3, CNV-REL-3, CNV-REL-4. Tests: T-TST-DOC-2, T-TST-DOC-3.
- [ ] **M9-T0d · End-user guide.** Spec: TST-DOC-1. Tests: T-TST-DOC-1. Done when: `docs/user-guide/` exists and `yarn check:docs` passes.
- [ ] **M9-T0e · Consumer test in Docker.** Spec: TST-REL-1 … TST-REL-4. Tests: T-TST-REL-2 … -4. Done when: `yarn test:consumer` passes locally.
- [ ] **M9-T0f · Release workflow.** Spec: CNV-REL-1, CNV-REL-2, TST-CI-7. Tests: T-TST-REL-6. Done when: `.github/workflows/ci.yml` and `release.yml` exist and `RELEASING.md` explains the secret and the steps.
- [ ] **M9-T0g · Ready-to-run image.** Spec: TST-IMG-1…4. Tests: T-TST-IMG-1…3. Done when: `yarn docker:demo` builds the stock image with the plugins, starts it with Postgres, passes the smoke checks, and `docs/user-guide/docker.md` explains demo and real use.
- [ ] **M9-T1 · End-to-end journeys.** Tests: T-TST-E2E-1 … -6.
- [ ] **M9-T2 · Accessibility suites.** Spec: TST-A11Y-1 … TST-A11Y-5. Done when: the ACR draft is in `docs/accessibility/ACR.md`.
- [x] **M9-T2a · Offline run.** Spec: TST-CI-6. Done when: the end-to-end suite passes with external network blocked.
- [ ] **M9-T3 · Security suites.** Spec: TST-SEC-1 … TST-SEC-6.
- [x] **M9-T4 · Docs.** Done when: every package README and `docs/migration-from-plugin-adr.md` exist, `docs/config-reference.md` points at the user guide's configuration page, and `SECURITY.md` explains how to report a vulnerability.
- [ ] **M9-T5 · Community proposal (optional, ADR025 §7).** Done when: `docs/proposal.md` is ready to paste into a community-plugins "new plugin" issue.

## M10 · Cryptography bill of materials (SPEC-12, ADR030)

- [x] **M10-T1 · Read and judge.** Spec: CBOM-READ-1 … CBOM-READ-4, CBOM-RULE-1 … CBOM-RULE-3. Tests: T-CBOM-READ-1 … -3, T-CBOM-RULE-1 … -3.
- [x] **M10-T2 · Backend.** Spec: CBOM-COL-1 … CBOM-COL-5, CBOM-API-1, CBOM-API-2. Tests: T-CBOM-COL-_, T-CBOM-API-_.
- [x] **M10-T3 · Service tab and asset page.** Spec: CBOM-UI-1 … CBOM-UI-5. Tests: T-CBOM-UI-1 … -5.
- [x] **M10-T4 · Portfolio and links to decisions.** Spec: CBOM-DEC-1, CBOM-DEC-2, CBOM-ORG-1 … -3, CBOM-UI-6 … -10. Tests: the matching T-CBOM-\*.

## M11 · Architecture pictures from Topologue (SPEC-13, ADR031)

- [x] **M11-T1 · Read the manifest and verify.** Spec: TOPO-MAN-1 … TOPO-MAN-3, TOPO-STALE-1. Tests: T-TOPO-MAN-1 … -3, T-TOPO-STALE-1.
- [x] **M11-T2 · Sanitise and describe pictures.** Spec: TOPO-FILE-3, TOPO-TEXT-1. Tests: T-TOPO-FILE-3, T-TOPO-TEXT-1.
- [x] **M11-T3 · Backend.** Spec: TOPO-FIND-1 … TOPO-FIND-5, TOPO-COL-1 … TOPO-COL-4, TOPO-STALE-2, TOPO-FILE-1, TOPO-FILE-2, TOPO-FILE-4 … TOPO-FILE-6. Tests: the matching T-TOPO-\*.
- [x] **M11-T4 · Architecture tab.** Spec: TOPO-UI-1 … TOPO-UI-6. Tests: the matching T-TOPO-UI-\*.
- [x] **M11-T5 · Overview card, organisation page and cbom link.** Spec: TOPO-LINK-1, TOPO-LINK-2.
- [x] **M11-T6 · Catalog to Topologue text.** Spec: TOPO-CAT-1 … TOPO-CAT-4. Tests: T-TOPO-CAT-1 … -4.
- [x] **M11-T7 · Read the catalog and draw it.** Spec: TOPO-CAT-5 … TOPO-CAT-8. Tests: T-TOPO-CAT-5 … -8.
- [x] **M11-T8 · Catalog diagram tab.** Spec: TOPO-CAT-9. Tests: T-TOPO-CAT-9.
