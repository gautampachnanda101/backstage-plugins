# Backstage plugins: decisions, organisation, cryptography and architecture

A suite of Backstage plugins that puts four things next to your catalog:

- **Decision records**: **Architecture Decision Records** and **RFCs** as catalog entities, with health and adoption numbers.
- **Organisation units**: an organisation tree of its own, which rolls the decision metrics up and shows each team's architecture.
- **Cryptography (CBOM)**: each service's cryptography, read from CycloneDX bills of materials, across the organisation.
- **Architecture (Topologue)**: the pictures that the [`topo`](https://github.com/gautampachnanda101/topologue) command exports, on an entity's Architecture tab, with Tech Insights facts, search and organisation links.

They read decisions from local git checkouts and from GitHub. You can install any one plugin on its own, and when you install more of them they work together. What is not built yet is listed under [Status](#status).

**Using these plugins? Start with the [user guide](https://gautampachnanda101.github.io/backstage-plugins/).** It shows how to install them, connect your repositories, set them up and use them, and it is written for the people who run Backstage and the people who use it. The rest of this page is for people who work on the plugins.

- Design: [docs/design/decision-records.md](docs/design/decision-records.md)
- Decisions: [docs/architecture-decisions](docs/architecture-decisions)
- Specification: [docs/spec](docs/spec/README.md)
- Run it in one command: the [demo image](docker/demo/README.md)
- After the release: [what is left to do](docs/post-release.md)

## Plugins

Each plugin has a frontend, a backend and a common library. The optional modules add features, and leaving one out never breaks the plugin.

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

The org-units plugins do not need the decision records plugins (ADR024). Install them alone, or together with decision records, which reads the tree to add up its numbers by team. With Topologue installed, a unit lists the architecture its groups own.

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

The Topologue plugins show the files that the `topo` command writes. `topo` is a separate tool, and Backstage does not need it to run. [Topologue with other plugins](docs/user-guide/topologue-integrations.md) explains how the pieces fit together and what each one needs.

## Status

What works today:

- Finding and reading ADRs and RFCs from local checkouts and from GitHub, with catalog entities and relations.
- The Decisions page (Explore, Dashboard, Attention, Health, Adoption, Engagement and Quality), and a page for each record that shows the repositories behind the decision and how pull requests looked before and after it.
- Home widgets, Tech Insights checks and repository facts, and search for ADRs and RFCs, including the words inside their diagrams.
- The organisation tree with permissions, and lifecycles, templates, rules and findings that you can change in settings.
- Publishing records to Confluence Cloud, from a record page, from the Publish page (one record, many, or whole org units), on a schedule, or through the backend API ([set up here](plugins/decision-records-backend-module-confluence/README.md)).
- Cryptography from CycloneDX bills of materials, for each service and across the organisation, with a dialog that proposes a decision as a pull request.
- Architecture pictures from Topologue exports on each entity, with Tech Insights facts and checks, search over workspaces and elements, and a team's architecture on its organisation unit.

What is not built yet:

- Source control providers for GitLab, Bitbucket and Azure DevOps. GitHub works, and another host needs a provider registered through the extension point.
- A screen for proposing a decision anywhere except the cryptography tab. The `POST /records/pr` API exists.
- Support for Confluence Data Center.
- Reading catalog `Group` entities as a source of organisation units.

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
