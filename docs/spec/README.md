---
id: SPEC-README
title: Decision Records implementation specification
audience: [humans, coding-agents]
---

# Decision Records: implementation specification

> **Summary:** This is the build specification for the `decision-records` Backstage plugin suite, which makes
> Architecture Decision Records (ADRs) and Requests for Comments (RFCs) first-class catalog entities. It is
> written for an implementer (human or AI agent) who has not seen the design discussions.

## How to use this spec

| You are…                          | Read                                                                                                                              |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| A coding agent starting work      | [`AGENTS.md`](../../AGENTS.md) → [SPEC-00](00-conventions.md) → [SPEC-11](11-milestones.md) → the spec named by your current task |
| A human reviewer                  | This page → [design overview](../design/decision-records.md) → the specs for the area you review                                  |
| Anyone unsure why something is so | The ADR listed in the spec's front matter, in [`docs/architecture-decisions/`](../architecture-decisions/)                        |

- The format of every spec file is defined in [STYLE.md](STYLE.md): front matter, requirement IDs such as `COM-LIFE-3`, and test IDs such as `T-COM-LIFE-3`.
- If a spec conflicts with an ADR or with an installed library, **stop and ask the user**. Record the decision, not the discussion.

## What is being built

- **Records as entities**: ADRs and RFCs are catalog kinds `ADR` and `RFC`, linked to components, systems, domains, APIs, groups and to each other.
- **Discovery**: repos on GitHub, GitLab, Bitbucket and Azure DevOps are scanned automatically. Records may live in a central architecture repo, in service repos, or in both.
- **Templates and lifecycles**: all adr.github.io templates are supported, plus custom templates and configurable status lifecycles.
- **Org model**: records map to an org → sub-org → team hierarchy, managed in the UI or in YAML.
- **Authoring**: pull requests only. Git is the source of truth.
- **Metrics**: health and adoption, computed from the records and from git activity (commits, PRs, branches, review comments).
- **Diagrams**: Mermaid, PlantUML, draw.io and the other formats in SPEC-01, all rendered securely.
- **Search**: records are indexed in Backstage search with rich facets.
- **Publishing**: records are mirrored to Confluence, automatically or manually.
- **Qualities**: enterprise security, WCAG 2.2 AAA accessibility as the target, performance at scale, and 100% test coverage.

## Spec index

| ID      | File                                         | Package                                                          | Milestone                 |
| ------- | -------------------------------------------- | ---------------------------------------------------------------- | ------------------------- |
| SPEC-00 | [00-conventions.md](00-conventions.md)       | all                                                              | M0                        |
| SPEC-01 | [01-common.md](01-common.md)                 | `plugin-decision-records-common`                                 | M1                        |
| SPEC-02 | [02-node.md](02-node.md)                     | `plugin-decision-records-node`                                   | M2                        |
| SPEC-03 | [03-catalog-module.md](03-catalog-module.md) | `plugin-catalog-backend-module-decision-records`                 | M3                        |
| SPEC-04 | [04-backend.md](04-backend.md)               | `plugin-decision-records-backend`                                | M4                        |
| SPEC-05 | [05-scm-providers.md](05-scm-providers.md)   | SCM providers (inside the catalog module)                        | M3                        |
| SPEC-06 | [06-confluence.md](06-confluence.md)         | `plugin-decision-records-backend-module-confluence`              | M7                        |
| SPEC-07 | [07-search.md](07-search.md)                 | `plugin-search-backend-module-decision-records` and the frontend | M8                        |
| SPEC-08 | [08-frontend.md](08-frontend.md)             | `plugin-decision-records`                                        | M5–M6                     |
| SPEC-09 | [09-metrics.md](09-metrics.md)               | backend metrics                                                  | M6                        |
| SPEC-10 | [10-testing.md](10-testing.md)               | all                                                              | every milestone           |
| SPEC-11 | [11-milestones.md](11-milestones.md)         | all                                                              | **task list: start here** |
| SPEC-12 | [12-cbom.md](12-cbom.md)                     | cbom plugins                                                     | M10                       |
| SPEC-13 | [13-topologue.md](13-topologue.md)           | topologue plugins                                                | M11                       |

## Related documents

- Decisions: [`docs/architecture-decisions/`](../architecture-decisions/), ADR001–ADR018
- Design overview: [`docs/design/decision-records.md`](../design/decision-records.md)
- Security threat model: [`docs/design/security.md`](../design/security.md)
- UI mockups: [`docs/design/mockups/*.dc.html`](../design/mockups/). These are the visual and behavioural reference for SPEC-08. Each file contains the markup and a `renderVals()` function that shows the intended behaviour.

## Glossary

| Term            | Meaning                                                                                          |
| --------------- | ------------------------------------------------------------------------------------------------ |
| Record          | An ADR or RFC markdown file, or a DB draft. Each record becomes one catalog entity               |
| ADR             | Architecture Decision Record (catalog kind `ADR`)                                                |
| RFC             | Request for Comments (catalog kind `RFC`)                                                        |
| Lifecycle       | A configurable set of statuses for a kind. Each status maps to a fixed **category** (ADR018)     |
| Status category | One of `open`, `accepted`, `rejected`, `retired`, `superseded`. The only fixed status vocabulary |
| Scope           | A path glob inside a repo, with its own settings (org, owner, numbering, lifecycle)              |
| Central repo    | A repo that holds records for many teams, e.g. `acme/architecture`                               |
| Service repo    | A repo whose records are about itself, e.g. `acme/payments-api/docs/adr`                         |
| Mirror          | The same record, identified by its frontmatter `id`, found in two repos (ADR013)                 |
| Org unit        | A node in the org tree, emitted as a catalog `Group` with `spec.type` `org`, `sub-org` or `team` |
| Reader identity | An SCM credential with read-only scopes, used for scanning and metrics                           |
| Author identity | An SCM credential with write scopes, used only to open PRs in opted-in repos                     |
| Publisher       | A component that mirrors records to an external system, e.g. Confluence                          |
| Renderer        | A server that turns diagram source into SVG, e.g. PlantUML, Kroki or draw.io export              |
| Health score    | A 0–100 score per record, rolled up per repo and per org (SPEC-09)                               |
| Snapshot        | A daily pre-aggregated metrics row per org unit                                                  |
