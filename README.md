# Backstage plugins: decisions, organisation, cryptography and architecture

A suite of Backstage plugins that puts four things next to your catalog:

- **Decision records**: **Architecture Decision Records** and **RFCs** as first-class catalog entities, with health and adoption metrics.
- **Organisation units**: an organisation tree of its own, which rolls the decision metrics up and shows each team's architecture.
- **Cryptography (CBOM)**: each service's cryptography, read from CycloneDX bills of materials, across the organisation.
- **Architecture (Topologue)**: the pictures that the [`topo`](https://github.com/gautampachnanda101/topologue) command exports, on an entity's Architecture tab, with Tech Insights facts, search and organisation links.

It works end to end on local git checkouts and on GitHub, and it is honest about what is not built yet (see [Status](#status)). Every plugin works alone; the others add to it when they are installed.

**Using these plugins? Start with the [user guide](https://gautampachnanda101.github.io/backstage-plugins/).** It shows how to install them, connect your repositories, set them up and use them, and it is written for the people who run Backstage and the people who use it. The rest of this page is for people who work on the plugins.

- Design: [docs/design/decision-records.md](docs/design/decision-records.md)
- Decisions: [docs/architecture-decisions](docs/architecture-decisions)
- Specification: [docs/spec](docs/spec/README.md)
- Run it in one command: the [demo image](docker/demo/README.md)
- After the release: [what is left to do](docs/post-release.md)

## Plugins

Each plugin is a frontend, a backend and a common library. The optional modules add to a plugin and never break it when they are left out.

### Decision records

| Package                                                               | Role                                                                       |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `@gpachnanda/plugin-decision-records`                                 | Frontend: Decisions page, record page, home widgets, entity cards          |
| `@gpachnanda/plugin-decision-records-backend`                         | Backend: metrics, record bodies, templates, org rules, authoring API       |
| `@gpachnanda/plugin-decision-records-common`                          | Kinds, templates, lifecycles, parser, permissions                          |
| `@gpachnanda/plugin-decision-records-node`                            | Backend library: SCM provider interface, settings, extension points        |
| `@gpachnanda/plugin-catalog-backend-module-decision-records`          | Catalog module: finds records in repositories and emits ADR/RFC entities   |
| `@gpachnanda/plugin-tech-insights-backend-module-decision-records`    | Optional: decision facts and checks for Tech Insights                      |
| `@gpachnanda/plugin-search-backend-module-decision-records`           | Optional: puts ADRs and RFCs, with their diagram text, in Backstage search |
| `@gpachnanda/plugin-decision-records-backend-module-diagram-renderer` | Optional: draws diagrams with a Kroki or PlantUML server you run           |
| `@gpachnanda/plugin-decision-records-backend-module-confluence`       | Optional: publishes ADRs and RFCs to Confluence Cloud as read-only pages   |

### Organisation units

| Package                                | Role                                                         |
| -------------------------------------- | ------------------------------------------------------------ |
| `@gpachnanda/plugin-org-units`         | Frontend: the organisation tree, a page with its own sidebar |
| `@gpachnanda/plugin-org-units-backend` | Backend: the tree, its API and database                      |
| `@gpachnanda/plugin-org-units-common`  | Shared types, permission and validation for org units        |

The org-units plugins are independent of decisions (ADR024): install them alone, or with decision records, which reads the tree to roll metrics up. With Topologue installed, a unit lists the architecture its groups own.

### Cryptography (CBOM)

| Package                           | Role                                                       |
| --------------------------------- | ---------------------------------------------------------- |
| `@gpachnanda/plugin-cbom`         | Frontend: a service's cryptography, and the organisation's |
| `@gpachnanda/plugin-cbom-backend` | Backend: collects CycloneDX CBOMs and judges their assets  |
| `@gpachnanda/plugin-cbom-common`  | CBOM parsing, rules and shared types                       |

### Architecture (Topologue)

| Package                                                        | Role                                                                          |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `@gpachnanda/plugin-topologue`                                 | Frontend: the Architecture tab and card, with pictures you can pick and zoom  |
| `@gpachnanda/plugin-topologue-backend`                         | Backend: finds each export, checks it against its source, serves its pictures |
| `@gpachnanda/plugin-topologue-common`                          | Reads the export manifest, sanitises pictures, works out if an export is old  |
| `@gpachnanda/plugin-topologue-backend/tech-insights` (subpath) | Optional: export facts and checks for Tech Insights                           |
| `@gpachnanda/plugin-topologue-backend/search` (subpath)        | Optional: puts workspaces and their elements in Backstage search              |

The Topologue plugins show what the `topo` command wrote; `topo` itself is a separate tool and is not required to run Backstage. How the integrations fit together, and what each one needs, is in [Topologue with other plugins](docs/user-guide/topologue-integrations.md).

## Status

Works: discovery and parsing of ADRs and RFCs from local checkouts and GitHub, catalog entities and relations, the Decisions page (Explore, Dashboard, Attention, Health, Adoption, Engagement and Quality), the record page with the repositories behind a decision and a before and after view, home widgets, Tech Insights checks and repository facts, search for ADRs and RFCs (the text and the words inside diagrams), the organisation tree with permissions, configurable lifecycles, templates, rules and findings, publishing to Confluence Cloud (through the backend API, [set up here](plugins/decision-records-backend-module-confluence/README.md)), cryptography from CycloneDX CBOMs per service and across the organisation, with a dialog that proposes a decision as a pull request, and architecture pictures from Topologue exports per entity, with Tech Insights facts and checks, search over workspaces and elements, and a team's architecture on its organisation unit.

Not built yet: source control providers for GitLab, Bitbucket and Azure DevOps (GitHub works; other hosts need a provider registered through the extension point); a screen for proposing a decision outside the cryptography tab (the `POST /records/pr` API exists); a screen for Confluence publishing; Confluence Data Center; reading catalog `Group` entities as a source of units.

Know before you deploy: Backstage shows a record to whoever your permission policy allows, and does **not** check who can read its repository. Records of private repositories are therefore visible to signed-in users unless your policy limits them.

## Quick start

You need `git` and either [asdf](https://asdf-vm.com) or Node 24 (Node 26 also works). You do **not** need to install Yarn: the repo ships it, and `./yarnw` runs it.

```sh
# 1. Only if you use asdf: install the pinned Node version (once)
asdf plugin add nodejs   # skip if you already have the plugin
asdf install

# 2. Install dependencies
./yarnw install

# 3. Fetch the demo repositories (needs internet; once, re-run to update)
./yarnw demo:prepare

# 4. Start the demo app and backend
./yarnw dev
```

`make` lists these and the other everyday commands (`make dev`, `make verify`, `make ports`, `make docker-demo`), with colour in a terminal.

Open <http://localhost:3000>. The catalog lists the demo ADRs and RFCs, which the backend reads from `.demo/repos`. The first start takes about a minute while the catalog loads. Sign in as **Guest**.

**`asdf install` fails with "Missing one or more of the following dependencies: tar, gpg".** The asdf nodejs plugin needs `tar` and `gpg` and stops when either is missing. Install them, then run `asdf install` again: on macOS `brew install gpg`; on Debian or Ubuntu `sudo apt install gnupg tar`. If you would rather not, skip asdf: install Node 24 or 26 any other way, and `./yarnw` will use it.

`./yarnw` uses the Node version pinned in `.tool-versions` when asdf is available, and otherwise the Node on your `PATH`. If you switch Node versions after installing, run `./yarnw install` again so native modules such as `better-sqlite3` match.

## Real git data

The demo reads sample data: commits come from local checkouts, and pull requests, approvals and review comments come from sample files, so the figures say so with a "Demo data" notice. GitHub is read by the built-in provider; other hosts need an `ScmProvider` registered through the extension point in `plugin-decision-records-node` (see [Status](#status)). Step-by-step setup is in the [user guide](docs/user-guide/README.md). Backstage's [GitHub Apps guide](https://backstage.io/docs/integrations/github/github-apps/) shows how credentials are configured once a provider uses them.

## Development

Run these before every commit. All must pass.

```sh
./yarnw tsc
./yarnw lint:all
./yarnw test:all          # 100% coverage enforced
./yarnw build:api-reports
./yarnw check:deps
./yarnw test:scripts
```

If you installed Yarn yourself, `yarn <command>` works the same as `./yarnw <command>`.

Some backend tests open a local port. They fail with `listen EPERM` inside a sandbox that blocks local ports; run them outside it.

## License

Apache-2.0
