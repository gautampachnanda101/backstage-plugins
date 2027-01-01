---
id: SPEC-00
title: Conventions, tooling and workflow
package: all
depends_on: [SPEC-README]
adrs: [ADR010, ADR011, ADR012, ADR017, ADR018, ADR025]
milestone: M0
req_prefix: CNV
---

# SPEC-00 · Conventions, tooling and workflow

> **Summary:** These rules apply to every package and every task: the environment, the commands, the TDD loop,
> package layout, coding standards, and the accessibility, performance and "no hard-coded vocabulary" rules.

## At a glance

|                        |                                                                                     |
| ---------------------- | ----------------------------------------------------------------------------------- |
| Applies to             | Every package, test and doc in this repo                                            |
| Gate before every push | `yarn verify` (everything CI runs; a pre-push hook runs it)                         |
| Coverage               | 100% for branches, functions, lines and statements                                  |
| Must not               | Lower thresholds, add coverage-ignore comments, log secrets, hard-code vocabularies |

## 1. Environment

| Item              | Value                                                                                    |
| ----------------- | ---------------------------------------------------------------------------------------- |
| Node              | `24.22.3` from `.tool-versions` (asdf). Backstage 1.57 supports `^24.15.0 \|\| ^26.13.0` |
| Package manager   | Yarn 4.19, vendored at `.yarn/releases/yarn-4.19.0.cjs`, `nodeLinker: node-modules`      |
| Backstage release | `1.57.4` (`backstage.json`)                                                              |
| TypeScript        | `~5.8`                                                                                   |
| Tests             | Jest via `backstage-cli package test`                                                    |
| License           | Apache-2.0                                                                               |

### Rules

- **CNV-ENV-1** MUST run every command with Node 24. If `node -v` is not v24, prefix the command with `asdf exec`.
- **CNV-ENV-2** MUST invoke yarn as `node .yarn/releases/yarn-4.19.0.cjs <args>` when `yarn` is not on the PATH.
- **CNV-ENV-4** SHOULD have a `Makefile` whose default target, `help`, lists every target with a one-line description, grouped, in colour only when the output is a terminal and `NO_COLOR` is not set. Each target MUST run a script that exists in `package.json` (through `./yarnw`), and MUST be declared `.PHONY`. A test fails when a target has no description or runs a missing script.
- **CNV-ENV-3** MUST NOT upgrade Backstage except with `yarn backstage-cli versions:bump`, as its own task.

## 2. Commands

| Purpose                 | Command (repo root)                                |
| ----------------------- | -------------------------------------------------- |
| Install                 | `yarn install`                                     |
| Type check              | `yarn tsc`                                         |
| Lint code               | `yarn lint:all`                                    |
| Lint docs               | `yarn lint:docs`                                   |
| All tests with coverage | `yarn test:all`                                    |
| One package             | `yarn workspace <npm-name> test`                   |
| API reports             | `yarn build:api-reports` (must have zero warnings) |
| Knip                    | `yarn build:knip-reports`                          |
| Dev app                 | `yarn dev` (frontend :3000, backend :7007)         |
| New package             | `yarn new`, then fix the name and folder per §4    |
| Changeset               | `yarn changeset`                                   |

## 3. TDD loop

### Rules

- **CNV-GATE-1** MUST have one command, `yarn verify`, that runs every check the `verify` job in `.github/workflows/ci.yml` runs, in the same order, and stops at the first failure. The `verify` job MUST run that same command (`node scripts/verify.mjs`) rather than a list of its own, so the two cannot differ, and a test MUST fail when the job lists a check of its own besides the install and the network audit. A `pre-push` hook in `.githooks/` MUST run it, and `yarn install` MUST point git at that folder (`prepare`). It MUST run under the Node version in `.tool-versions`, starting itself again under asdf when another is running. `git push --no-verify` skips it once; CI still runs it. When every file the push changes is a plain Markdown page (not under `src`, `examples` or `.demo`), it MAY run only `docs lint` and `docs match the code`; any other change, or a change it cannot read, MUST run every check, and `--all` runs every check whatever changed. In a pull request it reads the changed files from the merge commit, as it does locally from the branch. The checks MUST NOT inherit the variables that tell git which repository to use.
- [x] **T-GATE-1** `yarn verify` runs every check of the CI verify job, in the same order (CNV-GATE-1)
- [x] **T-GATE-3** `yarn verify` reads the Node major version from `.tool-versions` and runs again under asdf when another version is running (CNV-GATE-1)
- [x] **T-GATE-2** the pre-push hook runs `yarn verify`, and `prepare` points git at the hooks (CNV-GATE-1)
- [x] **T-GATE-4** `yarn verify` runs the checks without the variables git sets for a hook (`GIT_DIR`, `GIT_WORK_TREE`, `GIT_INDEX_FILE` and the like), so a test that runs git in a temporary folder cannot write to the real repository when the pre-push hook runs from a worktree (CNV-GATE-1)
- **CNV-GATE-2** MUST skip the heavy CI work, and only that, for a pull request that changes nothing but plain Markdown pages. Every check the ruleset requires still runs on every pull request and reports, so none is left pending: the workflow has no path filter, and `node scripts/verify.mjs --scope` writes `code=true|false` for the jobs that do their own work (`e2e`, `confluence-contract`), which gate every step after it on that output. Every other event (push to `main`, schedule, release) and `--all` say `code=true`. Gitleaks, commit checks and the documentation checks are never skipped.
- [x] **T-GATE-8** git is looked up in fixed folders and not along `PATH`, and a missing git leaves the change unreadable, so every check runs (CNV-GATE-1)
- [x] **T-GATE-5** `yarn verify` runs only the documentation checks when every changed file is a plain Markdown page, and every check otherwise (CNV-GATE-1)
- [x] **T-GATE-6** a pull request that changes only Markdown pages has no code to check, and `--all`, any other change, any other event and an unreadable change do (CNV-GATE-2)
- [x] **T-GATE-7** `ci.yml` has no path filter, and every step of `e2e` and `confluence-contract` after the scope step runs only when the scope says there is code (CNV-GATE-2)

- **CNV-GIT-1** MUST write every commit message in the Conventional Commits form `<type>[(scope)][!]: <summary>`. The type is one of `feat`, `fix`, `refactor`, `perf`, `docs`, `test`, `build`, `ci`, `chore` or `revert`. The summary is lower case, in the imperative ("add", not "added" or "adds"), has no full stop at the end, and the whole first line is at most 72 characters. A body, if there is one, follows a blank line, explains why the change was needed, and wraps at 72 characters (a line with a link, or an indented code line, may be longer). A breaking change has `!` after the type or a `BREAKING CHANGE:` footer.
- **CNV-GIT-2** MUST sign off every commit (`Signed-off-by:`, from `git commit -s`). Merge commits that git writes, and `Revert "..."`, are accepted as they are.
- **CNV-GIT-3** MUST check the message at three points: the `commit-msg` hook in `.githooks/` (installed by `prepare`, skipped once with `--no-verify`), a `commits` job in CI that checks the title of a pull request and every commit in it, and the branch ruleset, which requires that job to pass. The title is checked because a squash merge writes it as the commit on the default branch. The job skips the sign-off check for commits by Dependabot, the 72-character limit for the title of its pull requests, and the 72-character limit for the body lines of its commits, because it writes a long title and long package lists for a grouped update; the other rules still apply to both.
- **CNV-GIT-4** MUST keep the rules in one script, `scripts/check-commits.mjs`, used by all three points, and MUST NOT need a package for it (ADR019).
- [x] **T-GIT-1** a message that follows CNV-GIT-1 is accepted, and each rule it states has a message that breaks it and is refused with a reason (CNV-GIT-1)
- [x] **T-GIT-2** a commit without `Signed-off-by:` is refused, git's own merge messages and reverts are accepted (CNV-GIT-2)
- [x] **T-GIT-3** the hook, the `commits` job and the script agree: the hook calls the script, CI calls it for the title and for the commit range, Dependabot commits skip the sign-off, and its pull request titles and commit bodies skip only the length limits (CNV-GIT-3, CNV-GIT-4)
- [x] **T-GIT-4** a title that is over the length limit is refused unless the caller passes `--no-title-limit`, and the other title rules still apply then (CNV-GIT-3)
- [x] **T-GIT-5** a body line that is over the width limit is refused unless the caller passes `--no-body-width`, and the other message rules still apply then (CNV-GIT-3)

- **CNV-TDD-1** MUST work on exactly one task from SPEC-11 at a time, in order.
- **CNV-TDD-2** MUST write the test first, run it, and see it fail for the expected reason before you write the implementation.
- **CNV-TDD-3** MUST name each test after its spec test ID, e.g. `it('T-COM-LIFE-3 resolves synonyms', …)`.
- **CNV-TDD-4** MUST keep 100% coverage. Exclusions are limited to `src/index.ts`, `src/alpha.ts(x)`, `src/setupTests.ts` and `dev/`.
- **CNV-TDD-5** MUST keep index files to pure re-exports.
- **CNV-TDD-6** MUST NOT add `istanbul ignore` or `c8 ignore` comments. Delete unreachable code instead.
- **CNV-TDD-7** MUST run the full gate (see At a glance) before each commit.
- **CNV-TDD-8** MUST tick the task in SPEC-11, add a changeset, and sign off the commit with `git commit -s`.

## 4. Packages

| Folder under `plugins/`                            | npm name (`@gpachnanda/…`)                                | `backstage.role`                           |
| -------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------ |
| `decision-records-common`                          | `plugin-decision-records-common`                          | `common-library`                           |
| `decision-records-node`                            | `plugin-decision-records-node`                            | `node-library`                             |
| `catalog-backend-module-decision-records`          | `plugin-catalog-backend-module-decision-records`          | `backend-plugin-module`                    |
| `decision-records-backend`                         | `plugin-decision-records-backend`                         | `backend-plugin`                           |
| `decision-records-backend-module-confluence`       | `plugin-decision-records-backend-module-confluence`       | `backend-plugin-module`                    |
| `decision-records-backend-module-diagram-renderer` | `plugin-decision-records-backend-module-diagram-renderer` | `backend-plugin-module` (optional, ADR019) |
| `search-backend-module-decision-records`           | `plugin-search-backend-module-decision-records`           | `backend-plugin-module`                    |
| `decision-records`                                 | `plugin-decision-records`                                 | `frontend-plugin`                          |

The dev app lives in `packages/app` (new frontend system) and `packages/backend`.

- **CNV-APP-1** MUST NOT depend on a third-party web service for the dev app's home page. The stock Random Joke widget (`home-page-widget:home/random-joke`) calls one from the browser, so `app-config.yaml` and the Docker demo configuration (TST-IMG-2) disable it. The consumer test (TST-REL-1) is the opposite on purpose: it uses the stock app unchanged.
- **CNV-APP-3** MUST be safe to run again: before it uses a port, `yarn dev` and `yarn docker:demo` MUST check it, and when something holds it MUST say what (the program, its folder, or the container) and ask whether to stop it and continue, or abort. It MUST NOT stop anything without a yes, MUST NOT offer to stop a process owned by another user, and when there is no terminal MUST abort unless `ON_PORT_BUSY=stop` (or `abort`) answers for it.
- [x] **T-CNV-APP-4** a free port is used as it is; a busy one is named (who holds it, from where) and the user is asked to stop it or abort; no answer, a refusal or a process of another user aborts and nothing is stopped (covers CNV-APP-3)
- [x] **T-CNV-APP-5** a yes stops the holder (a process with a signal, a container with docker stop) and waits for the port, and says so when it does not free up; `ON_PORT_BUSY=stop|abort` answers without asking (covers CNV-APP-3)
- [x] **T-CNV-APP-2** the dev app lists every example catalog file under `catalog.locations`, and `yarn dev` prepares the demo repositories when `.demo/repos` is missing (covers CNV-APP-2)
- [x] **T-CNV-APP-4b** the Rust example reads only the RFC files, not the translations and companion files in their folders (covers CNV-APP-5)
- [x] **T-CNV-APP-6** the demo also reads proposals from Node.js, Kotlin and Go, each fetched by `demo:prepare` and scoped to its record files (covers CNV-APP-6)
- [x] **T-CNV-APP-3** this project's own ADRs are listed under `discovery.repos` and in `examples/example-repos.json` (covers CNV-APP-2)
- **CNV-APP-5** MUST scope an example repository to its record files only. A scope path that is a folder reads every Markdown file below it, so where a project keeps extra files beside each record (the Rust RFCs keep translations and parts in a folder per RFC), the scope is a glob of direct children, such as `text/*.md`.
- **CNV-APP-2** MUST load every file in `examples/` that holds catalog entities, and every example repository, when the dev app starts, and `yarn dev` MUST run the demo preparation when `.demo/repos` is missing. One of the example repositories is this project, so its own ADRs and git history show real records.
- **CNV-APP-6** MUST also show records from several ecosystems and layouts, as examples of what the plugins read: Node.js enhancement proposals (`nodejs/node-eps`, in the repository root), Kotlin's KEEP (`Kotlin/KEEP`, `proposals`) and Go's design documents (`golang/proposal`, `design`), each as RFCs scoped to its record files (CNV-APP-5). They are examples: the Docker demo lets an end user switch them off (TST-IMG-13).
- [x] **T-CNV-ENV-4** every Makefile target is described, phony and runs an existing script; `make help` lists them all and is free of colour codes when piped or when `NO_COLOR` is set (CNV-ENV-4)
- [ ] **T-CNV-APP-1** `app-config.yaml` and the generated Docker demo configuration set `home-page-widget:home/random-joke` to `false` under `app.extensions` (covers CNV-APP-1)

### Rules

- **CNV-PKG-1** MUST set `backstage.pluginId: "decision-records"` and list all eight packages in `backstage.pluginPackages`.
- **CNV-PKG-2** MUST set `repository.url` to this repository, `repository.directory: "plugins/<folder>"`, `bugs` to this repository, `homepage` to the user guide site (`https://gautampachnanda101.github.io/backstage-plugins/`), and `publishConfig.access: public`.
- **CNV-PKG-3** MUST respect the dependency direction `common ← node ← {catalog-module, backend, confluence-module, search-module}` and `common ← frontend`.
- **CNV-PKG-4** MUST NOT import a node or backend package from the frontend.
- **CNV-PKG-5** MUST name every package `@gpachnanda/<name>` (ADR025). The scopes `@backstage-community` and `@backstage` MUST NOT be used for our packages.

## 4b. Releasing (ADR025)

### Rules

- **CNV-REL-1** MUST publish only from `.github/workflows/release.yml` on `main`, to npmjs.com with provenance and public access, through npm trusted publishing (OIDC). No npm token is stored. The job that installs and builds has no publish identity: it packs each package and uploads the tarballs, and the one job that holds the identity downloads them and publishes them without installing anything (`scripts/publish-packs.mjs`). It checks every package with a dry run before it publishes any, and skips a version that npm already serves, so a release that stopped half way can be run again. Only packages whose stable `X.Y.Z` version is higher than in the previous push are published, and a lower or unstable version stops the release, and so does a package that is not on npmjs.com yet, because trusted publishing cannot publish a first version, and it is better to find that in the plan than after the consumer test (`scripts/release-plan.mjs`). Changesets choose the bump and write the changelog.
- **CNV-REL-2** MUST NOT publish unless the consumer test (TST-REL-1) passed on the same commit.
- **CNV-REL-3** MUST keep every package name, repository URL and install command in the documentation equal to what the `package.json` files say (TST-DOC-2).
- **CNV-REL-4** MUST update `docs/user-guide/` in the same change as any change to behaviour or configuration that an end user can see (TST-DOC-3).

## 5. Coding standards

### Rules

- **CNV-CODE-1** MUST compile under TypeScript `strict` with no `any`. Use `unknown` and narrow it.
- **CNV-CODE-2** MUST NOT use the non-null `!` operator unless a comment on the same line explains why it is safe.
- **CNV-CODE-3** MUST validate every external input with zod: HTTP input, YAML, frontmatter, webhooks and config.
- **CNV-CODE-4** MUST throw only `@backstage/errors` types (`InputError`, `NotFoundError`, `NotAllowedError`, `ConflictError`).
- **CNV-CODE-5** MUST log through the injected `LoggerService`, and MUST NOT log tokens, auth headers, file contents or comment bodies.
- **CNV-CODE-6** MUST use ISO-8601 UTC strings at API boundaries.
- **CNV-CODE-7** MUST keep parsing, scoring and resolution in pure functions, and inject I/O through interfaces.
- **CNV-CODE-8** MUST follow the dependency rules in §5b (CNV-DEP-\*), and document why in the package README for every runtime dependency that is not a Backstage package.
- **CNV-CODE-9** MUST add TSDoc with a `@public` or `@alpha` tag to every export, otherwise the API report fails.
- **CNV-CODE-10** MUST name files in camelCase `.ts`, React components in PascalCase `.tsx`, and tests `*.test.ts(x)` next to their subject.

## 5b. Dependencies and external products (ADR019)

### Rules

- **CNV-DEP-1** MUST keep every core feature working with only Backstage, its database and the configured SCM. No other service may be required.
- **CNV-DEP-2** MUST keep every other integration (Confluence, tier-2 diagram renderers, future publishers) optional, off by default and in its own module where practical. When one is absent, the UI shows "not configured", never an error.
- **CNV-DEP-3** MUST NOT make runtime network calls except to configured SCM hosts and explicitly configured optional integrations. No CDN assets, remote fonts, telemetry or update checks.
- **CNV-DEP-4** MUST choose libraries in this order:
  1. Backstage packages and components
  2. libraries already in Backstage's dependency tree
  3. platform built-ins
  4. a new small library with an allowed license
  5. in-house code
- **CNV-DEP-5** MUST use only these licenses for runtime dependencies: MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC, 0BSD. A dual license is acceptable when one option is allowed.
- **CNV-DEP-6** MUST NOT add runtime dependencies that have install scripts, native addons, or network access of their own.
- **CNV-DEP-7** MUST pass `yarn check:deps` (`scripts/check-deps.mjs` against `dependency-allowlist.json`). Every runtime dependency is listed there with its source (`backstage`, `builtin-family` or `new`) and a justification.
- **CNV-COMPAT-1** MUST build decision screens in the plugin itself, from public Backstage APIs (`@backstage/*` stable and `/alpha` entry points). The plugin MUST NOT override, patch, restyle or replace another plugin's pages, cards or theme.
- **CNV-COMPAT-2** MUST work alongside community plugins without requiring them. Integrations with Tech Insights, Catalog Graph and the like are optional modules or app-config; removing one never breaks the decisions screens.
- **CNV-COMPAT-3** MUST stay compatible with new Backstage releases: declare `@backstage/*` as peer or Backstage-managed versions, run `yarn backstage-cli versions:bump` in CI against the latest release, and keep the gate green.
- **CNV-DEP-8** MUST use the concrete choices in the ADR019 §4 table. For example:
  - `@backstage/integration` credential providers
  - `@octokit/rest` with the throttling and retry plugins, for GitHub only
  - `fetch` for the other REST APIs
  - `p-limit`, `luxon`, `zod`, `yaml`, `minimatch`, `jose`
  - `remark-frontmatter` plus the unified/remark family
  - `react-markdown` and `rehype-sanitize`
  - `dompurify`, plus `jsdom` on the server
  - `@backstage/ui` and `EntityRelationsGraph`

Test-only tools (`msw`, `jest-axe`, `@axe-core/playwright`, `@backstage/*-test-utils`) are devDependencies and exempt from CNV-DEP-5.

## 6. No hard-coded vocabularies (ADR018)

### Rules

- **CNV-VOC-1** MUST treat these as data, each with a built-in default and a config override: statuses and lifecycles, templates, finding codes with their labels, explanations and fixes, record types, checks (rules) at the level of all records, a kind, a type and a template, file-name conventions per template, tag taxonomy, health weights and thresholds, discovery rules, diagram renderers, and the Confluence page-tree pattern.
- **CNV-VOC-2** MAY hard-code only: the kinds `ADR` and `RFC`, the status categories `open`, `accepted`, `rejected`, `retired`, `superseded`, the relation type names, and the authoring modes.
- **CNV-VOC-3** MUST branch on a status **category**, never on a status id such as `'accepted'`.

## 7. Accessibility (ADR017)

### Rules

- **CNV-A11Y-1** MUST use `@backstage/ui` components when one exists. Verified exports include `Button`, `Table`, `Tabs`, `Dialog`, `Checkbox`, `Select`, `SearchField`, `Accordion`, `TagGroup`, `VisuallyHidden`, `HeaderPage` and `PluginHeader`. Otherwise use native elements.
- **CNV-A11Y-2** MUST NOT attach click handlers to `div` or `span`.
- **CNV-A11Y-3** MUST meet 7:1 text contrast and 3:1 non-text contrast, and MUST NOT convey status by colour alone.
- **CNV-A11Y-4** MUST make interactive targets at least 44×44 CSS px, with a focus ring at least 3 px wide.
- **CNV-A11Y-5** MUST give an `aria-label` to every icon-only button and a `<label>` to every field, and MUST link error text with `aria-describedby`.
- **CNV-A11Y-6** MUST announce dynamic counts and results in an `aria-live="polite"` region.
- **CNV-A11Y-7** MUST give every chart a text summary and a data-table toggle, and every graph a "View as list" toggle.
- **CNV-A11Y-9** MUST give every visual representation (tree, graph, chart, diagram, status pill, KPI tile) an equivalent text representation, and every text-only structure a visual one where it helps. Both are available at once or by a toggle. The text carries the same facts (name, type, origin, counts, status), and shape or position is never the only carrier.
- **CNV-A11Y-8** MUST run `jest-axe` in every component test, and fail the test on any violation.

## 8. Performance (ADR011)

### Rules

- **CNV-PERF-1** MUST paginate every list endpoint with `limit` (default 25, max 100) and an opaque `cursor`.
- **CNV-PERF-2** MUST use `fields` projections and filters on catalog reads, and MUST NOT read the whole catalog.
- **CNV-PERF-3** MUST limit outbound SCM and Confluence calls with `p-limit`, per host (default 4).
- **CNV-PERF-4** MUST parse a file at most once per content hash (memoised by `sha256(content)`).
- **CNV-PERF-5** MUST serve metrics from `metric_snapshots`. Only the daily job aggregates.

## 9. Config

### Rules

- **CNV-CFG-1** MUST declare each backend package's config in `config.d.ts`, referenced from `package.json` `configSchema`.
- **CNV-CFG-2** MUST mark secret keys with `@visibility secret`.
- **CNV-CFG-3** MUST validate config with zod at startup and fail fast with a clear message. The full tree is in SPEC-04 §8.

## Done when

- [ ] The gate command passes on an empty workspace with all seven package skeletons.
- [ ] `yarn lint:docs` passes on all of `docs/`.
- [ ] Coverage thresholds of 100 are present in the root `package.json`.
