---
id: SPEC-10
title: Testing strategy, fixtures and quality gates
package: all
depends_on: [SPEC-00]
adrs: [ADR010, ADR011, ADR014, ADR017, ADR025, ADR028]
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

- [x] **T-TST-E2E-1** the catalog lists the fixture ADRs and RFCs, and the record page shows the body, diagrams, relations graph and list
- [x] **T-TST-E2E-2** creating an org unit in the UI produces a Group entity within 1 provider cycle (the test triggers the refresh), and deleting it removes the Group
- [x] **T-TST-E2E-3** search "kafka" returns records, including a diagram-label match, and the facets narrow the results
- [x] **T-TST-E2E-4** dashboard numbers equal the fixture world's expected values
- [ ] **T-TST-E2E-5** the wizard with the local provider writes files under `fixtures/out/…` and shows the PR link
- [ ] **T-TST-E2E-6** manual publish against the Confluence mock server (msw in the backend under `NODE_ENV=test`) shows "Published"
- [x] **T-TST-E2E-7** the Engagement tab lists the fixture records and offers the same figures as a table (MET-ENG-8)
- [x] **T-TST-E2E-8** the Quality tab shows compliance, review waits, links and impact, each as text (MET-CMP-4, MET-SLA-5, MET-LNK-5, MET-IMP-5)
- [x] **T-TST-E2E-10** a record that names a component shows "What this decision is about" with the repository behind it, as a table (FE-SUB-1, MET-SUB-1)
- [x] **T-TST-E2E-9** the decisions tabs are reachable and operable with the keyboard alone (TST-A11Y-3)
- [x] **T-TST-A11Y-2** axe finds no violation on any decisions page in light, dark and forced-colors mode at 320 and 1440 px, nothing makes a page wider than 320 px, and a selected Tech Radar entry is readable in dark mode, and the search page with the decision facets open has no violation outside Backstage's own result rows (TST-A11Y-2, FE-VIS-11, SRCH-FE-6)
- [x] **T-TST-CI-8** the CI workflow has the end-to-end job with fixtures, the browser install and the failure report (TST-CI-8)
- [x] **T-TST-CI-9** the consumer check reports on every pull request: the trigger has no path filter, every step after the scope step is gated on it, and the scope script says yes for plugins, the guide and the harness and no for anything else (TST-CI-7)
- [x] **T-TST-CI-10** the security workflow runs CodeQL on pull requests, `main` and weekly with `security-events: write` in that job only, runs dependency review on pull requests with a high severity limit, and pins every action to a commit (TST-CI-3)
- [x] **T-TST-CI-11** the SBOM is built in CycloneDX on every security run and in the release pack job, and `check-sbom` refuses one that is empty, not CycloneDX, or without `@backstage/` packages (TST-CI-5)
- [x] **T-TST-CI-12** a CI or security run on `main` is never cancelled by a later push, and a pull request run is (TST-CI-1)
- [x] **T-TST-E2E-OFF-1** only localhost, data, blob and about URLs count as local (TST-CI-6)
- [x] **T-TST-E2E-OFF-2** the refusing proxy answers 403 to HTTP and CONNECT, answers its health path, and logs each attempt (TST-CI-6)
- [x] **T-TST-E2E-OFF-3** a proxy nobody asked leaves no log, and blank log lines are not attempts (TST-CI-6)
- [x] **T-TST-CI-13** the e2e job runs the suite a second time with `E2E_OFFLINE=1` (TST-CI-6)
- [x] **T-TST-CI-14** the root Jest configuration gives each test at least 30 seconds (TST-CI-9)
- [x] **T-TST-CI-18** a folder or file argument is made absolute and refused when it starts with `-`, is empty or has the wrong extension; a release version must be a plain version; a base address must be http or https, and the demo data is only sent to one (covers TST-CI-18)
- [x] **T-TST-CI-15** the security workflow has a `trivy` job (`fs` scan, `vuln,secret,misconfig`, high and critical, unfixed ignored, fails the job) and a `gitleaks` job (full history, checksum-verified binary, `--redact`, not the licence-keyed action), both with `contents: read` only and no secret (TST-CI-15)
- [x] **T-TST-CI-16** `.sonarcloud.properties` excludes `examples/techdocs-site/**`, the generated TechDocs site (TST-CI-16)
- [x] **T-TST-CI-19** `make-app` refuses an app folder outside `/app` and the temporary folder, and `publish-packs` refuses a folder outside `RUNNER_TEMP` (or the working folder when that is not set), both before they do anything else (TST-CI-19)

## 5. CI gates

### Rules

- **TST-CI-1** MUST run, on every PR: `yarn tsc`, `yarn lint:all`, `yarn lint:docs`, `yarn test:all` (100% coverage), `yarn build:api-reports`, `yarn build:knip-reports`, and Playwright end-to-end with axe.
- **TST-CI-2** MUST run the PostgreSQL integration tests in CI through a Postgres service container.
- **TST-CI-3** MUST run CodeQL and dependency review, and `yarn npm audit --severity high` MUST report no findings. CodeQL and dependency review run in `.github/workflows/security.yml` (CodeQL on pull requests, on `main` and weekly; dependency review on pull requests, failing on a high severity finding), using GitHub's own actions pinned to a commit. They are not required checks, so a scanner outage does not block a merge.
- **TST-CI-4** MUST fail when any `*.bench.test.ts` exceeds its budget. No `*.bench.test.ts` exists yet, so nothing is enforced until the first benchmark is written (ADR011).
- **TST-CI-5** MUST run `yarn check:deps` (CNV-DEP-7) and publish an SBOM (CycloneDX) as a build artifact. The `security` workflow builds it on every run, and the release workflow's pack job builds one with each release (ADR014 section 10). Both are built from the lockfile at that commit, without installing anything. The per-run one is kept for 7 days and the release one for 90. `scripts/check-sbom.mjs` fails the run when the document is not CycloneDX or lists no `@backstage/` package, so an empty SBOM is never published silently.
- **TST-CI-7** MUST run the consumer test (TST-REL-1) on every PR that changes `plugins/`, `docs/user-guide/`, `scripts/consumer/` or `docker/consumer/`, and again in the release workflow before publishing. The `consumer` check is required on every PR, so the workflow MUST NOT filter its trigger by path: it runs on every PR, reports `consumer`, and skips the work (the job passes) when no such path changed (`scripts/consumer/scope.mjs`). A required check that is never reported blocks the PR for good.
- **TST-CI-8** MUST run the Playwright suite as its own job on every pull request (`yarn e2e`), against the demo app configured by `config/e2e.yaml` and the offline fictional repositories built by `scripts/build-demo-fixtures.mjs`, so the run needs no access to source control providers and gives the same answer every time. The job keeps the HTML report as an artifact when it fails.
- **TST-CI-9** MUST give each unit test 30 seconds (`jest.testTimeout` in the root `package.json`). Jest's default of 5 seconds is shorter than a cold first render with `jest-axe` takes, so a gate such as the pre-push `yarn verify` failed on a slow or busy machine, not on a defect. Coverage thresholds stay at 100%.
- **TST-CI-18** MUST check what our scripts take from outside before using it. `scripts/lib/args.mjs` gives `dirArg` and `fileArg` (an argument that starts with `-` could be read as an option, and a file must have the extension the script reads), `releaseVersion` (a version that comes from the network and becomes a package spec for `npx` is a plain `X.Y.Z` or prerelease, nothing else) and `httpBase` (the address the demo data is sent to is http or https). `scripts/check-sbom.mjs` also keeps its file inside the folder it runs in, written where the file is read, because SonarQube Cloud did not follow that check through a helper. The consumer image copies the helper (TST-REL-15).
- **TST-CI-6** MUST run the end-to-end suite a second time with **all non-localhost network blocked** (Playwright `route('**', abort-unless-localhost)`, plus backend `HTTP(S)_PROXY` pointing at a refusing proxy). The run fails on any attempted external request: no CDN, no fonts, no telemetry, no public renderer (ADR019 §1). With `E2E_OFFLINE=1`, `e2e/offline.ts` aborts and fails on any request that is not local (`isLocalUrl`), and `playwright.config.ts` starts `scripts/e2e/refusing-proxy.mjs` and gives the backend `NODE_USE_ENV_PROXY=1`, `HTTP(S)_PROXY` and a `NO_PROXY` of localhost; the global teardown fails the run if the proxy logged anything. The CI `e2e` job runs both passes, so the required check covers both.
- **TST-CI-15** MUST scan for known vulnerabilities and for committed secrets with free, open source tools that need no account or stored token. The `security` workflow runs Trivy on the repository (`fs` scan: dependency vulnerabilities, secrets and misconfigurations, high and critical findings only, unfixed ones left out) and Gitleaks on the whole git history (the command line tool, checked against its published checksum, matches redacted in the log), because a secret that was committed and then deleted is still leaked. Both use read-only access. `gitleaks` is a required check on `main`, because a leaked secret cannot be taken back after a merge; `trivy` is not, because a new advisory in a dependency we cannot yet upgrade would otherwise block every merge, so its findings stay visible instead.
- **TST-CI-16** MUST keep generated files out of the SonarQube Cloud analysis. `.sonarcloud.properties` excludes `examples/techdocs-site/**`, the MkDocs output that is checked in for the demo, so the issue list shows only code we write and can fix. Add a path there only for output that a tool generates.
- **TST-CI-19** MUST check a folder given on the command line where it is used. `scripts/consumer/make-app.mjs` builds only inside `/app` (the consumer container) or the temporary folder, and `scripts/publish-packs.mjs` reads tarballs only from inside `RUNNER_TEMP` (the working folder when that is not set). Each checks the resolved path itself, before any network or file work, and exits with an error that names the allowed folder. The check is written in the script, not in a shared helper, because SonarQube Cloud accepts a check next to the use and not one behind a function call.

## 6. Release verification and the end-user guide (ADR025)

### Purpose

Prove that the packages an end user installs from npm work in a fresh Backstage app, and that the guide they follow is correct.

### Rules

- **TST-REL-1** MUST provide `yarn test:consumer`, which starts a throw-away npm registry and Postgres in Docker, publishes every non-private package to that registry, installs them into a fresh app and runs the smoke journeys against it.
- **TST-REL-1a** MUST NOT collide with a Backstage already running on the host: the app is published on host ports 13000 (frontend) and 17007 (backend), overridable with `CONSUMER_FRONTEND_PORT` and `CONSUMER_BACKEND_PORT`, and listens on `0.0.0.0` inside the container. Yarn's immutable-install and minimum-package-age protections are switched off only inside that throw-away container, because the packages were published seconds earlier and the app's lockfile is new. The guide itself tells users not to switch them off (troubleshooting).
- **TST-REL-2** MUST create the app with `@backstage/create-app` at the release in `backstage.json`, and MUST install and configure the packages only through `docs/user-guide/install.md`, by running its blocks in order: every `sh consumer-step` block as a shell command in the app folder, and every `consumer-edit` block as a file edit (`file="…"` plus either `before="…"`, which inserts the block above the first line that contains that text, or `append`, which adds it to the end of the file and creates the file if needed). A step the guide does not contain is not run.
- **TST-REL-16** MUST hold every `@backstage/cli*` package of the created app at the version in the release manifest, as `resolutions` set before the first install. The CLI modules have `^` ranges, so a newer Backstage release would otherwise put modules into the app that its CLI cannot load.
- **TST-REL-19** MUST, in the full demo, check that the catalog holds a record in each of the layouts added from the architecture-decision-record repository (`arc42`, `edgex`, `gareth-morgan`, `gig-cymru`, `itd`) and that the Gareth Morgan one, which has no front matter and says ACTIVE, is read as active, so the image proves that the templates read their examples (COM-TPL-9). `FORMAT_TEMPLATES` in `scripts/consumer/smoke.mjs` lists them, and a test holds the list equal to the examples in `examples/decision-formats`.
- **TST-REL-3** MUST check, over HTTP against the running consumer app: the frontend is served, a guest can sign in, the catalog lists the guide's sample ADR, and the decision-records and org-units backends answer. The consumer app also installs the search module through `docs/user-guide/search.md` (`CONSUMER_EXTRAS=search`), and a search for the sample record's title answers with that record once (SRCH-COL-5).
- **TST-REL-3a** SHOULD, once M9-T1 exists, also run the Playwright journeys T-TST-E2E-1 and T-TST-E2E-4 with axe (TST-A11Y-2) against the consumer app.
- **TST-REL-4** SHOULD run the consumer test weekly against the newest `@backstage/create-app`, and report a failure without blocking releases (CNV-COMPAT-3).
- **TST-REL-5** MUST fail a package when `yarn pack` output has no `dist` folder, has a `workspace:` dependency, ships test or fixture files, or lists a `main` or `types` entry that is missing.
- **TST-REL-8** MUST decide first, in a plan job, whether any package has a version to publish: one that this push raised (CNV-REL-1), or one that is in the repository but that npmjs.com does not serve, as after a release that stopped half way or a first publish done later. When there is none, the consumer test and the release are skipped; when it does, the release waits for the consumer test (CNV-REL-2). The plan job also names, in a warning annotation, every publishable package that npmjs.com does not know yet, so a package whose first publish was never done cannot stay missing unnoticed; the run still succeeds, because a failure would turn every unrelated push red.
- **TST-REL-9** SHOULD provide `yarn test:released`, which runs the consumer test (TST-REL-1) against the packages as published on npmjs.com instead of a throw-away registry: it publishes nothing, switches the throw-away registry off for the app (an empty `CONSUMER_REGISTRY` in `docker/consumer/compose.released.yaml`), and first checks that npmjs.com serves, for every non-private package, the version in its `package.json`, failing with the list of those that are missing (npm needs a few minutes to serve a new version).
- **TST-REL-7** SHOULD keep the consumer app's Yarn cache between local runs (a mounted folder, `.docker-app/yarn-cache` by default), so the packages Backstage depends on are downloaded once. MUST NOT reuse our own packages from that cache: they are republished on every run under the same version, so the harness deletes every cached file of our scope before it installs.
- **TST-REL-15** MUST copy into the consumer image every local file that `scripts/consumer/make-app.mjs` and `steps.mjs` import (`docker/consumer/Dockerfile`), because the image holds only the files it names and a missing import shows up as `ERR_MODULE_NOT_FOUND` only when the consumer test runs inside Docker.
- **TST-DOC-1** MUST provide `docs/user-guide/` with `README.md`, `install.md`, `configure.md`, `use.md`, `upgrade.md` and `troubleshooting.md`, written in plain language: second person, short sentences, every term explained where it first appears, and every setting shown with what it does, its default and an example.
- **TST-DOC-2** MUST check, with `yarn check:docs`, that every user-facing document (the README files and `docs/user-guide/`) names only packages that exist; that no document uses the old scope (`@backstage-community`) for one of our packages; that no document links to another copy of this repository; and that every relative link points to a file and anchor that exist. Specs may name packages that are planned.
- **TST-DOC-3** MUST check, with `yarn check:docs`, that every configuration key declared in a package's `config.d.ts` appears in `docs/user-guide/configure.md`, and every key documented there is declared.

### Tests

- [ ] **T-TST-REL-1** the pack check reports a package without `dist`, with a `workspace:` dependency, with test files, or with a missing `main` → fails; a good package → passes (covers TST-REL-5)
- [ ] **T-TST-REL-2** the consumer harness extracts the `sh consumer-step` and `consumer-edit` blocks from the guide in order, applies an edit before a line or at the end of a file, and ignores other blocks (covers TST-REL-2)
- [ ] **T-TST-REL-3** the consumer test in Docker publishes, installs, starts the app and passes the HTTP checks (covers TST-REL-1, TST-REL-3)
- [ ] **T-TST-REL-12** the search guide page installs the module, adds it to the backend and limits the catalog collator; the consumer app asks for it, and `test:consumer` and `test:released` run the search check (covers TST-REL-3)
- [ ] **T-TST-REL-13** a search answer counts only when it holds the sample record exactly once (covers TST-REL-3, SRCH-COL-5)
- [x] **T-TST-REL-16** the CLI packages are held at the manifest versions and nothing else changes, a version that is not plain is refused, and the app is pinned before it is installed (covers TST-REL-16)
- [x] **T-TST-REL-19** the smoke check names the template of each example record, and there is one example for each (covers TST-REL-19)
- [ ] **T-TST-REL-4** the scheduled workflow runs the consumer test with the newest create-app and does not gate releases (covers TST-REL-4)
- [ ] **T-TST-DOC-1** the guide files exist and each has a title, a summary line and no unexplained abbreviation from the glossary list (covers TST-DOC-1)
- [ ] **T-TST-DOC-2** the docs check reports an unknown package, a `@backstage-community` name, a foreign repository link and a broken link → fails; the repository's documents → pass (covers TST-DOC-2, CNV-REL-3)
- [ ] **T-TST-DOC-3** the docs check reports a declared key missing from `configure.md` and a documented key that is not declared → fails (covers TST-DOC-3, CNV-REL-4)
- [ ] **T-TST-REL-5** every package name in `plugins/*/package.json` starts with `@gpachnanda/`, `repository` fields point at this repository, and `homepage` fields point at the user guide site (`https://gautampachnanda101.github.io/backstage-plugins/`) (covers CNV-PKG-2, CNV-PKG-5)
- [ ] **T-TST-REL-6** the release workflow publishes only on `main`, with provenance and an OIDC identity, no stored npm secret, after the consumer job succeeded (covers CNV-REL-1, CNV-REL-2, TST-CI-7)
- [ ] **T-TST-REL-7** the harness removes cached files of our scope and keeps every other cached file; the compose file mounts the Yarn cache folder into the app (TST-REL-7)
- [ ] **T-TST-REL-8** the release workflow's plan job runs before the consumer test, and the consumer and release jobs run only when the plan says to publish (covers TST-REL-8)
- [ ] **T-TST-REL-9** the released-version check lists the packages whose version npmjs.com does not serve (and says so when a lookup fails), and passes when all are served; the released compose override empties `CONSUMER_REGISTRY` and adds no publish step (covers TST-REL-9)
- [ ] **T-TST-REL-10** the first-publish and trusted-publisher scripts list every non-private package under `plugins/`, and no other, so a new package cannot be forgotten (covers CNV-REL-1)
- [ ] **T-TST-REL-11** no job that has `id-token: write` installs or builds, the pack job has none, and the tarballs travel from the pack job to the publish job as an artifact (covers CNV-REL-1)
- [ ] **T-REL-1** only packages whose stable version increased are published; a package new since the previous push counts as 0.0.0 (CNV-REL-1)
- [ ] **T-REL-2** a lower or unstable version, or a non-public package, stops the release; private packages are ignored (CNV-REL-1)
- [ ] **T-REL-4** a package to publish that npmjs.com answers 404 for stops the plan with the package name and a pointer to `RELEASING.md`; a lookup that fails any other way does not (covers CNV-REL-1, TST-REL-8)
- [ ] **T-REL-7** a package whose current version npmjs.com answers 404 for is in the plan even when the push did not raise it; a lookup that fails any other way does not add it (covers CNV-REL-1, TST-REL-8)
- [ ] **T-REL-6** a package under `plugins/` that npmjs.com answers 404 for, but that is not in the plan, is named in a `::warning` annotation on every run, which still succeeds (covers CNV-REL-1, TST-REL-8)
- [ ] **T-REL-5** the publish script dry-runs every package before it publishes any, publishes with provenance and no install scripts, skips a version that npm already serves, publishes nothing when a dry run fails, and fails when it has no package (covers CNV-REL-1)

### The ready-to-run image (stock Backstage + our plugins)

- **TST-IMG-1** MUST provide `yarn docker:build`, which builds a production image of a stock Backstage app that installs the plugins only through `docs/user-guide/install.md` (TST-REL-2). The image is built with the Dockerfile that `@backstage/create-app` generates (`packages/backend/Dockerfile`), unmodified. No plugin source is copied into it: the packages come from the registry (the throw-away one before a release, npmjs.com after).
- **TST-IMG-2** MUST provide `yarn docker:demo`, which builds that image and starts it with Postgres from `docker/stock/compose.yaml`. Running it again replaces the demo that is already running, and clears its database. The demo has the same catalog as the repository's demo app: its allowed kinds, its example entities (systems, components, users) from `examples/`, which is mounted into the container, its pre-built TechDocs and its app extensions, all taken from `app-config.yaml` and `config/techdocs-prebuilt.yaml`, so that every `decision-for` reference resolves and Docs pages are not empty. The demo mode shows the guide's sample records, needs no credentials and no internet after the build, and is served by the backend alone on `DECISIONS_PORT` (default 7007). The container image is the same in demo and real use: only configuration differs.
- **TST-IMG-3** MUST support real use of the same image with a GitHub App or token through Backstage's `integrations.github` and `decisionRecords.discovery`, and explain it in `docs/user-guide/docker.md`. Settings in that page are checked by TST-DOC-3.
- **TST-IMG-4** MUST run the smoke checks of TST-REL-3 against the running demo, so the image that people run is the image that is tested. `yarn docker:demo` MUST fail, and say why, when Docker is missing or the port is taken.
- **TST-IMG-5** MUST include a HashiCorp Vault container in the demo stack (a pinned image in dev mode, for trying only) with a one-shot setup job that enables the Transit engine, creates an RSA key for the GitHub App, writes a sample secret, and creates a token that may only sign with that key (policy `backstage-signer`). The app is configured with that token and the `vault-transit` signer (SCM-GH-2a, T-SCM-GH-5), so no private key is in the app's settings.
- **TST-IMG-6** MUST provide `yarn docker:vault-check`, which proves against the running Vault: the signer token makes a GitHub App JWT whose signature verifies with Vault's public key; the same token is refused when it tries to read the key material and when it tries to read the secrets engine.
- **TST-IMG-7** MUST show decisions linked to what they are about: the demo records are `decision-for` a component, a system, a domain, an API and a resource, and every one of those entities exists in the demo catalog (`examples/examples.yaml`), so no record page warns of a relation that cannot be found.
- **TST-IMG-8** The demo image MUST include Tech Insights: its backend, its jsonfc checker, its page, and the decision-records fact retriever, installed by the steps of `docs/user-guide/tech-insights.md` (the builder runs them with `CONSUMER_EXTRAS=tech-insights`). The consumer test (TST-REL-1) does not, so it stays the stock minimal install. The demo configuration carries the `techInsights` section of `app-config.yaml`, and the smoke checks (TST-IMG-4) see the Tech Insights backend answer and a decision fact for a record.
- **TST-IMG-9** With `GITHUB_TOKEN` set (and `DECISIONS_LIVE` not `0`), `yarn docker:demo` MUST read the public example repositories (every discovery repository outside the made-up `acme` organisation) live from GitHub, by listing them under `decisionRecords.dev.localRepos.live` (SCM-LOC-6), so their pull requests, approvals and review comments are real. The `acme` repositories stay on sample files. Without a token it needs no credentials and everything is sample data. `/about` says which (BE-ABOUT-1).
- **TST-IMG-10** MUST provide a self-contained demo image (ADR028): `docker build -f docker/demo/Dockerfile` on top of the stock image of TST-IMG-1, adding the example repositories (`/data/repos`), the example catalog and TechDocs (`/data/examples`) and the demo settings, with an in-memory SQLite database, guest sign-in, no Vault and no mounts. `docker run -p 7007:7007 <image>` MUST start a working demo on its own. `APP_CONFIG_app_baseUrl` and `APP_CONFIG_backend_baseUrl` override its address, and a `GITHUB_TOKEN` passed at run time reads the public example repositories live (TST-IMG-9). It MUST carry no secret of ours.
- **TST-IMG-11** The demo image MUST include search: the module and its settings, installed by the steps of `docs/user-guide/search.md` (`CONSUMER_EXTRAS=tech-insights,search`), and the sidebar's Search link opens the decision results (SRCH-COL-5).
- **TST-IMG-12** MUST publish the demo image from the release workflow (CNV-REL-1) after the packages are on npm: a job that needs the release job builds it from the packages as published, starts it with a plain `docker run`, runs the smoke checks of TST-REL-3 against it, and only then pushes it. It is pushed as `decision-records-demo` to `ghcr.io/gautampachnanda101` with the workflow's `GITHUB_TOKEN`, and to `docker.io/gautampachnanda` signing in with the `DOCKERHUB_USERNAME` and `DOCKERHUB_TOKEN` secrets when both exist (a warning, not a failure, when they do not). Tags are the version of `@gpachnanda/plugin-decision-records` and `latest`, for `linux/amd64` and `linux/arm64`, with an SBOM and provenance. Every action is pinned to a commit. The image carries OCI labels and index annotations (title, description, version, source, licence), and after the push the job sets the Docker Hub page (a short description and `docker/demo/README.md`) when the secrets exist; a failure there is a warning, not a failed release. Only pushes to `main` publish; the image job is the only one with `packages: write`, and no step has a secret beyond the two named.
- **TST-IMG-17** MUST be runnable by an end user on Linux, macOS and Windows (Docker Desktop, Linux containers), and its documentation MUST work in Bash, PowerShell and `cmd` alike: every `docker run` shown is a single line with no quotes and no line continuation, and settings are given in an env file passed with `--env-file`. This covers `docs/user-guide/docker.md` and the Docker Hub README. The image itself is Linux only (`linux/amd64`, `linux/arm64`).
- **TST-IMG-16** MUST have the demo image answer a search for its sample record within 45 seconds of the backend being ready. The smoke check of the image (TST-REL-3) counts the time from readiness and fails when it is exceeded, so a search that is broken for the first minute cannot ship. The consumer test keeps a generous wait of five minutes.
- **TST-IMG-18** MUST explain, in the search guide, the Docker guide and the Docker Hub README, that the search page can show "Error encountered while fetching search results" for ADRs and RFCs for the first minute or so after a start, because it is Backstage's own search building its first index once the catalog has filled, and that it goes away.
- **TST-IMG-19** MUST let a presenter show the demo off from the published image with one command, `make show` (`yarn demo:published`): it pulls the newest image, starts it as the container `decision-records-demo-show`, waits until the smoke checks of TST-REL-3 pass, and prints the address and where to click. `DECISIONS_PORT` chooses the port (and sets the app's own address to match), `DEMO_TAG` a version, `NO_EXAMPLES=1` switches the examples off, and a `GITHUB_TOKEN` in the environment is passed by name only. `make show-update` fetches the newest image without starting it, `make show-down` stops it and `make show-logs` follows its log. `make show` always pulls first, and replaces a demo that is already running. It builds nothing and mounts nothing.
- **TST-IMG-21** The labels and annotations of the pushed image MUST carry the version it is tagged with (`org.opencontainers.image.version`), not a placeholder.
- **TST-IMG-22** The `techInsights` section of `app-config.yaml`, which the demo configuration carries (TST-IMG-8), MUST schedule `repositoryFactRetriever` and MUST define the repository checks of the package `defaults.yaml` (`repoCiPassingCheck`, `repoPrFlowHealthyCheck`, `repoBusFactorCheck`, `repoNoStaleBranchesCheck`) unchanged, so that a component's scorecard shows builds, review flow, ownership and branches. It MUST NOT carry checks that only test that metadata exists, such as a title or a description.
- **TST-IMG-23** MUST place the TechDocs sources of a demo component inside the demo repository that its source location names, at the path its `techdocs-ref` gives (`docs/<name>`), because TechDocs resolves `dir:` against the source location and not against the catalog file. `scripts/build-demo-fixtures.mjs` copies `examples/docs/<name>` there. Otherwise the Docs tab fails with "does not exist" when TechDocs builds on demand.
- **TST-IMG-24** MUST define, in the scopes example catalog, every group that an entity there names as its owner, so no demo page shows "relations ... can't be found in the catalog".
- **TST-IMG-25** MUST have the records of the scopes examples found by scanning, so that their text can be read (BE-API-5) and the example catalog declares no ADR or RFC entity of its own. `scripts/demo-scope-records.mjs` lists them with the name the scanner gives each, and `scripts/build-demo-fixtures.mjs` writes them: a service's beside its code in `docs/adr`, the central ones in folders the architecture repository's settings list. The demo and the end-to-end run scan every repository that holds one.
- **TST-IMG-26** The demo image MUST include cryptography (CBOM) and the Confluence publisher with the diagram renderer, installed by the steps of `docs/user-guide/cryptography.md` and `confluence.md`. The publisher stays off: the image has no Confluence settings. The smoke check MUST find assets on the organisation's cryptography page. The consumer test installs both guides too.
- **TST-IMG-26** The catalog graph page that the demo configuration carries (`page:catalog-graph` in `app-config.yaml`) MUST follow the organisation hierarchy and go deep enough to reach the top-level organisation: it offers the `parentOf`/`childOf` relation pair and has `maxDepth` of at least 3 (system, owning team, sub-organisation, organisation).
- **TST-IMG-27** The same page MUST open on the organisation structure so that the organisations are readable: the kinds `System`, `Group` and `Domain` and the relations `ownedBy`/`ownerOf`, `parentOf`/`childOf` and `partOf`/`hasPart` are selected by default, each of them is also offered in the filter, and the viewer can widen both. A link that sets `maxDepth` itself overrides the default.
- **TST-IMG-28** The demo image MUST write the pull requests it would open to `/data/pull-requests`, a folder that the Dockerfile creates and gives to the `node` user, and not to the shared `/tmp`; only that one step runs as root.
- **TST-IMG-20** The image build (TST-IMG-12) runs straight after the packages are published, and npmjs.com and the mirror it installs from (`registry.yarnpkg.com`) can each take minutes to serve a new version. So before it installs anything it MUST wait until both serve the tarball of the version it is building, checking every ten seconds, and MUST fail naming the version and the registries that still do not serve it after ten minutes. A request that fails counts as not served yet. A release whose image job failed this way is repaired by re-running the job (CNV-REL-1).
- **TST-IMG-13** The example repositories and catalog in the demo image (the made-up Acme ones, and the public ones from Backstage, MADR, React, Rust, Node.js, Kotlin and Go) MUST be plain settings, not code, so that an end user can switch them off or keep only some with environment variables alone, given in an env file (TST-IMG-17): `APP_CONFIG_decisionRecords_discovery_repos` replaces the list of repositories and `APP_CONFIG_catalog_locations` the catalog files. `docs/user-guide/docker.md` MUST show both, with an example that keeps one repository.
- **TST-IMG-30** The demo image MUST be able to read its demo repositories through Backstage's URL reader, so that the plugins that read that way (cryptography) find their files. The image builder runs `docker/demo/local-readers.md` after the guides, which registers `localUrlReaderService` in the app's backend. It is for the demo only: it is not in the user guide, and the consumer test does not run it. Without it every demo component is unreadable and the cryptography page stays empty.
- **TST-IMG-31** The demo image MUST carry the architecture pictures: the builder runs `docs/user-guide/architecture.md`, which installs the topologue plugins and the optional package `@gpachnanda/topologue` that draws a picture from text, so that a System or a Domain of the demo catalog has a drawn Catalog diagram. A user who installs the plugins without that package still gets the text (SPEC-13 TOPO-CAT-6).
- **TST-IMG-32** The demo image MUST add the Topologue modules for Tech Insights and search (`@gpachnanda/plugin-topologue-backend/tech-insights` and `/search`, TOPO-LINK-4), because it has both plugins and a demo shows every part. The steps are in `docker/demo/topologue-modules.md`, which the builder runs after the `tech-insights`, `search` and `architecture` extras (`CONSUMER_EXTRAS=...demo-topologue`) and which the consumer image copies. The settings, the fact retriever and the two checks, come from the demo's `app-config.yaml`. A user guide never adds them for a reader who lacks the plugin they feed.
- **TST-IMG-33** MUST fail the build when a plugin or module that `packages/backend/src/index.ts` loads is not also added by a step of the demo image, so a part that works in the dev app cannot be missing from what people run. A part may stay out only when it is listed in `NOT_IN_THE_IMAGE` in `scripts/image/image.test.mjs` with the reason. A feature is not done until its plugin, its modules and its settings are in the demo image and a check proves it there (AGENTS.md).
- **TST-IMG-34** MUST let the demo image be rebuilt and pushed on demand, without a release: `.github/workflows/image.yml` runs by hand (`workflow_dispatch`) and is the same workflow that the release calls (`workflow_call`), so the two cannot differ. It builds from the packages on npm, runs the smoke test and then pushes, so a change to the demo steps or settings reaches the published image without a version bump.
- [ ] **T-TST-IMG-8** every entity that a demo decision is for exists in the example catalog, and the demo has decisions for a component, a system, a domain, an API and a resource (covers TST-IMG-7)
- [x] **T-TST-E2E-11** the Decisions tab of a component lists as many decisions as its Overview card, and the stock ADRs tab is not shown (FE-REL-3)
- [x] **T-MET-SUB-1** a source location is read for GitHub and GitLab styles, a monorepo folder, a non-web address, the slug fallback and no annotation (MET-SUB-1)
- [x] **T-MET-SUB-2** a component, system, domain, API and resource each reach their components (MET-SUB-2)
- [x] **T-MET-SUB-3** a repository is listed once with every component of the record in it (MET-SUB-3)
- [x] **T-MET-SUB-4** a missing entity, an empty list and a vanished component are handled (MET-SUB-4)
- [x] **T-MET-SUB-5** at most 200 components are looked up, and the page says so (MET-SUB-5)
- [x] **T-TST-EX-1** every entity a sample record in `docs/user-guide/link-decisions.md` is for exists in `examples/catalog/decision-scopes.yaml`
- [x] **T-TST-EX-2** the example catalog has a component alone in its repository, a monorepo shared by several components, and a component with no source location
- [x] **T-TST-EX-3** the sample records cover one component, several components, a system, a domain, an API and a resource
- [x] **T-TST-EX-4** there is a record file for every sample record in the guide, at the path the guide shows, including an RFC and a record with no subject, and each names entities of `examples/catalog/decision-scopes.yaml`
- [x] **T-TST-EX-5** every component of `examples/catalog/decision-scopes.yaml` names a CBOM in `cbom.backstage.io/location` (`local://acme/<repository>/<path>.json`), the demo repositories hold each one and no other, every file is a CycloneDX 1.6 CBOM with at least 3 cryptographic assets and a place for each, components that share a monorepo get a file each, and the files differ: between them they show SHA-1, TLSv1.1, RSA-2048, ML-KEM-768 and AES-256-GCM, so the Cryptography tab can be tried on any example component (CBOM-COL-1)
- [ ] **T-TST-IMG-9** the guide page for Tech Insights has runnable steps, and the builder runs them only when `CONSUMER_EXTRAS` asks for them; the demo configuration carries `techInsights` (covers TST-IMG-8)
- [ ] **T-TST-IMG-11** the demo layer copies the examples and settings in, sets an in-memory database and no Vault, and starts Backstage with the demo settings; the stock Dockerfile is untouched (covers TST-IMG-10, TST-IMG-1)
- **TST-IMG-36** MUST NOT build the demo image in a release whose changes since the previous release commit are only Markdown pages, version numbers and the ranges on our own packages that a release raises (`scripts/image/image-scope.mjs`, run by the plan job). Any other change, a comparison that fails, or no earlier release to compare with MUST build it. The comparison is with the previous release commit and not with the push before, so a code change merged earlier and waiting for this release is seen. Running `image.yml` by hand always builds.
- [ ] **T-TST-IMG-12** the builder asks for the search extra, and the search settings come from the install guide steps (covers TST-IMG-11)
- [x] **T-TST-IMG-36** pages alone, and a raised version with raised ranges on our own packages, do not need an image; any other change, an unreadable package.json or a new package does (TST-IMG-36)
- [ ] **T-TST-IMG-13** the release workflow has an `image` job that needs `release`, runs only on `main`, smoke-tests before it pushes, pushes to both registries with the right names and tags, skips Docker Hub with a warning when its secrets are missing, pins every action, and gives `packages: write` to no other job; the image is tagged and built for both architectures in one bake (covers TST-IMG-12)
- [ ] **T-TST-IMG-14** the guide has a section that switches the examples off with the two settings and shows keeping one repository (covers TST-IMG-13)
- [x] **T-TST-IMG-29** the cryptography and Confluence guide pages have steps that install and switch the plugins on (covers TST-IMG-26)
- [ ] **T-TST-REL-14** the search check counts its budget from readiness, and a budget that is used up fails at once (covers TST-IMG-16)
- [x] **T-TST-REL-15** every local file that `make-app.mjs` and `steps.mjs` import is copied by the consumer Dockerfile (covers TST-REL-15)
- [ ] **T-TST-IMG-23** every documented component whose source location is a demo repository gets `mkdocs.yml` at the path its `techdocs-ref` names, and a repository with no docs gets none (covers TST-IMG-23)
- [ ] **T-TST-IMG-24** every owner named in the scopes catalog is a Group defined in it (covers TST-IMG-24)
- [ ] **T-TST-IMG-25** every record of the scopes examples is a file in a scanned folder of a scanned repository under the name the scanner gives it, and the example catalog declares none (covers TST-IMG-25)
- [ ] **T-TST-IMG-19** the arguments run the published image on the chosen port with matching addresses, switch the examples off on request, never contain a token value, and the Makefile targets run existing scripts (covers TST-IMG-19)
- [ ] **T-TST-IMG-21** the push passes the plugin version to the bake, so the version label is the tag (covers TST-IMG-21)
- [ ] **T-TST-IMG-22** the demo app schedules the repository retriever and carries each repository check of `defaults.yaml` unchanged, and has no title or description check (covers TST-IMG-22)
- [ ] **T-TST-IMG-20** the tarball is looked for on both registries; the wait returns when both serve it, keeps waiting while either does not or a request fails, fails naming the version and registry on timeout, and the image build calls it before it builds (covers TST-IMG-20)
- [ ] **T-TST-IMG-18** the three pages name the error text, Backstage's search and the first index (covers TST-IMG-18)
- [x] **T-TST-IMG-26** the demo catalog graph page offers `parentOf`/`childOf` and goes at least three deep (covers TST-IMG-26)
- [x] **T-TST-IMG-27** the demo catalog graph page defaults to the kinds System, Group and Domain and the ownership, hierarchy and part-of relations, each of which is offered in the filter (covers TST-IMG-27)
- [x] **T-TST-IMG-28** the Dockerfile creates `/data/pull-requests` owned by `node` after a single `USER root` step and returns to `USER node`, and the demo configuration points at it (covers TST-IMG-28)
- [ ] **T-TST-IMG-17** the run commands in the guide and the Docker Hub README are one line without quotes or continuation, and the settings are in env files (covers TST-IMG-17)
- [ ] **T-TST-IMG-16** the image's smoke check asks for the 45 second budget (covers TST-IMG-16)
- [ ] **T-TST-IMG-15** the image carries its description and source as labels and annotations, the Docker Hub page is set from `docker/demo/README.md` after the push without putting the token anywhere but the sign-in, and a failure does not fail the release (covers TST-IMG-12)
- [ ] **T-TST-IMG-10** the public repositories are the live ones, only with a token and not with `DECISIONS_LIVE=0`, and the compose file passes them to the app (covers TST-IMG-9)
- [ ] **T-TST-IMG-1** the image build uses the Dockerfile generated by create-app and copies nothing from `plugins/` (covers TST-IMG-1)
- [ ] **T-TST-IMG-2** `docker/stock/compose.yaml` has Postgres with a health check, the app waiting for it, the published port taken from `DECISIONS_PORT`, and the sample records mounted read-only (covers TST-IMG-2)
- [ ] **T-TST-IMG-6** the compose file has a pinned Vault image with a health check and a setup job that the app waits for, and the app's authoring settings use the Vault signer and carry no private key (covers TST-IMG-5)
- [ ] **T-TST-IMG-7** the setup script gives the signer token a policy that allows signing with the one key and nothing else (covers TST-IMG-5, TST-IMG-6)
- [ ] **T-TST-IMG-3** `yarn docker:demo` ends with the smoke checks green against the running image (covers TST-IMG-4; needs Docker)
- [x] **T-TST-IMG-30** the image builder asks for the `demo-readers` steps, which import and register the local reader before the backend starts, and the builder's Dockerfile copies them (covers TST-IMG-30)
- [x] **T-TST-IMG-31** the image builder asks for the `architecture` extra and the builder's Dockerfile copies its guide (covers TST-IMG-31)
- [x] **T-TST-IMG-32** the image builder asks for the `demo-topologue` extra after Tech Insights, search and architecture, its steps add both modules, and the consumer image copies the page (TST-IMG-32)
- **TST-IMG-35** MUST, before it builds, wait until the npm registry lists every published package at the version in the checkout (`scripts/image/wait-published.mjs`), for up to five minutes, and fail naming the ones it does not list. The image is built from the registry, and a release that has just published can be ahead of what npm lists.
- [x] **T-TST-IMG-33** every `@gpachnanda` plugin or module that the dev backend loads is added by a step of the demo image, or listed with a reason (TST-IMG-33)
- [x] **T-TST-IMG-35** the image job waits for npm to list every package at this version, names the ones still missing after the attempts, and stops as soon as all are listed (TST-IMG-35)
- [x] **T-TST-IMG-34** the image workflow runs by hand and by call, the release calls it, and it builds, smoke-tests and pushes (TST-IMG-34)

## Done when

- [ ] The CI workflow (`.github/workflows/ci.yml`) implements TST-CI-1 … TST-CI-4.
- [ ] Every fixture listed in TST-FIX-1 … TST-FIX-4 exists.
