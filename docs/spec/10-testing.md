---
id: SPEC-10
title: Testing strategy, fixtures and quality gates
package: all
depends_on: [SPEC-00]
adrs: [ADR010, ADR011, ADR014, ADR017]
milestone: every milestone
req_prefix: TST
---

# SPEC-10 · Testing

> **Summary:** All work is test-first, with 100% coverage. This spec defines the test layers, the shared
> fixtures, the security and accessibility test suites, and the CI gates.

## At a glance

| Layer               | Tool                                                                                  | Where                                   |
| ------------------- | ------------------------------------------------------------------------------------- | --------------------------------------- |
| Unit                | Jest                                                                                  | `*.test.ts` next to the source          |
| Backend integration | `@backstage/backend-test-utils` (`startTestBackend`, `mockServices`, `TestDatabases`) | backend packages                        |
| HTTP contracts      | `msw` handlers per vendor                                                             | `src/__testUtils__/msw/<vendor>.ts`     |
| Component           | `@backstage/frontend-test-utils`, `@testing-library/react`, `jest-axe`                | frontend                                |
| End-to-end          | Playwright + `@axe-core/playwright`                                                   | `e2e/` at repo root, against `yarn dev` |
| Performance         | Jest benchmark tests with generated data                                              | `*.bench.test.ts`                       |

## 1. Fixtures

### Rules

- **TST-FIX-1** MUST keep the fixture repos in `fixtures/repos/<owner>/<name>/`, served by the local provider (SPEC-05 §6):
  - `acme/architecture`: a central repo with `.backstage/decisions.yaml`, 3 scopes, ADRs in each built-in ADR template, a custom `acme-arb` lifecycle scope, mirrors, broken links, and a Mermaid, PlantUML (C4) and draw.io (`.drawio.svg`) diagram each
  - `acme/payments-api`: a service repo with default scopes, a canonical mirror, and records in MADR minimal and Nygard formats
  - `acme/platform-rfcs`: RFCs in both RFC templates, covering every `rfc-default` status
  - `acme/legacy-adr`: MADR 2 and 3 files referenced through `backstage.io/adr-location` (plugin-adr interop)
  - `acme/broken`: an invalid `decisions.yaml`, a 1 MB+ record, a YAML bomb, and a path traversal attempt
- **TST-FIX-2** MUST give each fixture repo a `.activity.json` with commits, PRs (merged, open, closed, one with zero approvals) and branches (one stale).
- **TST-FIX-3** MUST provide catalog fixture entities in `fixtures/catalog/*.yaml`: org Groups (some in YAML, to test shadowing), Users with SCM login annotations, and Components, Systems, Domains and APIs that the records reference.
- **TST-FIX-4** MUST make the "fixture world" for metrics (T-MET-D-1) a single TypeScript module that exports the inputs together with their hand-computed expected outputs.

## 2. Security suites (from `docs/design/security.md`)

### Rules

- **TST-SEC-1** MUST cover webhooks per SCM: valid, invalid, missing signature, replay, oversize, and rotation.
- **TST-SEC-2** MUST cover permissions: allow and deny on every route, and private-repo mirroring with hit, miss and unresolvable cases.
- **TST-SEC-3** MUST include a rendering XSS corpus (`fixtures/security/xss/*.md`) run through the frontend markdown renderer, the Confluence renderer and the SVG sanitiser.
- **TST-SEC-4** MUST include a secrets scan: every test that triggers an error asserts that no configured secret appears in logs (captured `mockServices.logger`), errors or responses.
- **TST-SEC-5** MUST cover the Confluence safeguards: space allowlist, private refusal, restriction fail-closed, drift, and the kill switch.
- **TST-SEC-6** MUST cover diagrams: public renderer refusal, traversal, size and timeout limits.

## 3. Accessibility suites (ADR017)

### Rules

- **TST-A11Y-1** MUST run `expect(await axe(container)).toHaveNoViolations()` in every component test.
- **TST-A11Y-2** MUST run axe in Playwright on every page, in light mode, dark mode and `forced-colors: active`, at 320 px and 1440 px widths.
- **TST-A11Y-3** MUST include keyboard-only end-to-end scripts for: explore and filter, search and filter, open a record and switch tabs, the graph's "View as list", the wizard end to end, org "Move to…", and publish.
- **TST-A11Y-4** MUST include a contrast unit test over all colour tokens: ≥ 7:1 for text, ≥ 3:1 for non-text.
- **TST-A11Y-5** SHOULD record manual screen-reader passes (NVDA + Firefox, JAWS + Chrome, VoiceOver + Safari) in `docs/accessibility/ACR.md` before each minor release.

## 4. End-to-end journeys (Playwright, dev app with fixtures)

### Tests

- [ ] **T-TST-E2E-1** the catalog lists the fixture ADRs and RFCs, and the record page shows the body, diagrams, relations graph and list
- [ ] **T-TST-E2E-2** creating an org unit in the UI produces a Group entity within 1 provider cycle (trigger a refresh in the test)
- [ ] **T-TST-E2E-3** search "kafka" returns records, including a diagram-label match, and the facets narrow the results
- [ ] **T-TST-E2E-4** dashboard numbers equal the fixture world's expected values
- [ ] **T-TST-E2E-5** the wizard with the local provider writes files under `fixtures/out/…` and shows the PR link
- [ ] **T-TST-E2E-6** manual publish against the Confluence mock server (msw in the backend under `NODE_ENV=test`) shows "Published"

## 5. CI gates

### Rules

- **TST-CI-1** MUST run, on every PR: `yarn tsc`, `yarn lint:all`, `yarn lint:docs`, `yarn test:all` (100% coverage), `yarn build:api-reports`, `yarn build:knip-reports`, and Playwright end-to-end with axe.
- **TST-CI-2** MUST run the PostgreSQL integration tests in CI through a Postgres service container.
- **TST-CI-3** MUST run CodeQL and dependency review, and `yarn npm audit --severity high` MUST report no findings.
- **TST-CI-4** MUST fail when any `*.bench.test.ts` exceeds its budget.
- **TST-CI-5** MUST run `yarn check:deps` (CNV-DEP-7) and publish an SBOM (CycloneDX) as a build artifact.
- **TST-CI-6** MUST run the end-to-end suite a second time with **all non-localhost network blocked** (Playwright `route('**', abort-unless-localhost)`, plus backend `HTTP(S)_PROXY` pointing at a refusing proxy). The run fails on any attempted external request: no CDN, no fonts, no telemetry, no public renderer (ADR019 §1).

## Done when

- [ ] The CI workflow (`.github/workflows/ci.yml`) implements TST-CI-1 … TST-CI-4.
- [ ] Every fixture listed in TST-FIX-1 … TST-FIX-4 exists.
