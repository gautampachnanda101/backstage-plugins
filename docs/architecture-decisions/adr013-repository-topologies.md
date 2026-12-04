---
id: adrs-adr013
title: 'ADR013: Support central, per-service and hybrid repository topologies'
description: Records may live in one architecture repo, in individual service repos, or both
status: accepted
date: 2026-12-02
---

> **Decision:** Support central, per-service and hybrid repo layouts through scopes in `.backstage/decisions.yaml`.

## Context

Organisations store decision records in different ways:

- **Central**: one architecture repo, e.g. `architecture/decisions/<org>/<team>/…`,
  holding records for many orgs, systems and components.
- **Per-service**: `docs/adr` inside each service repo.
- **Hybrid**: both at once. Cross-cutting decisions are central, local ones live
  with the code, and some local records are mirrored centrally.

Whatever the topology, every record must resolve to the right org, owner,
numbering scope and catalog entity.

## Decision

1. **Record scopes in repo YAML.** `.backstage/decisions.yaml` lists `records[]`
   entries. Each entry has a `path` glob and optional `org`, `owner`,
   `decisionFor`, `tags`, `numberingScope` and `template`. A central repo
   declares many scopes, for example `decisions/payments/**` mapped to
   `org: fintech/payments`.
2. **Precedence per record**, highest first:

   1. the record's own frontmatter
   2. the matching scope in repo YAML (most specific glob wins)
   3. repo-level YAML
   4. the org-unit default
   5. app-config defaults

   This extends ADR004.

3. **Numbering** is per scope (default: per directory). `ADR-0007` is unique
   only inside its scope, so the UI always shows the number together with the
   repo and scope.
4. **Identity.** The entity name is `<repo-slug>-<scope-slug>-<kind>-<number>`,
   truncated and hashed to meet catalog name limits. An optional frontmatter
   `id` (a global key such as `payments/adr-0007`) takes precedence and is used
   to de-duplicate.
5. **Mirrors in hybrid setups.** When two files share the same frontmatter `id`,
   or one declares `canonical: <url>`, one entity is emitted. Its source is the
   canonical file, and the other location is listed under
   `spec.mirrors` (shown on the record page). If neither file declares
   canonical, the service repo wins. When the conflict cannot be resolved,
   a health warning is raised.
6. **Authoring target.** The wizard offers the repos the user may write to: the
   central repo scopes and/or the component's own repo. Each org can set
   `authoring.target: central | component | ask`.
7. **Discovery is unchanged** (ADR005). Central repos are usually listed
   explicitly in app-config. Each repo is scanned once per change, however many
   scopes it holds.

## Worked example

A **scope** is a folder (or glob) inside a repo whose records share the same settings. A central
repo declares one scope per team. A service repo usually needs no file at all, because the
default scopes `docs/adr` and `rfcs` apply.

```yaml
# acme/architecture/.backstage/decisions.yaml   (central repo)
version: 1
location: central
records:
  - id: fintech-payments
    kind: ADR
    path: decisions/fintech/payments # every .md file under this folder…
    org: group:default/fintech-payments # …belongs to this org unit
    owner: group:default/payments-core
    template: madr-4-full
  - id: platform-infra
    kind: ADR
    path: decisions/platform/infra
    org: group:default/platform-infra
    owner: group:default/infra-team
    lifecycle: acme-arb # this team uses the ARB lifecycle (ADR018)
  - id: platform-rfcs
    kind: RFC
    path: rfcs/**
    org: group:default/platform
```

Here is what happens to three files:

| File                                                                                  | Matching scope     | Result                                                                                                      |
| ------------------------------------------------------------------------------------- | ------------------ | ----------------------------------------------------------------------------------------------------------- |
| `decisions/fintech/payments/0042-adopt-kafka.md`                                      | `fintech-payments` | ADR-0042, org Fintech › Payments, owner payments-core, MADR template. Numbering is unique inside this scope |
| `decisions/platform/infra/0007-service-mesh.md`                                       | `platform-infra`   | ADR-0007 with the ARB lifecycle. Two different ADR-0007s can exist in two scopes without clashing           |
| `decisions/fintech/payments/0043-otel.md` with frontmatter `owner: group:default/sre` | `fintech-payments` | Owner is `sre`, because frontmatter beats the scope (rule 2)                                                |

## Consequences

- The resolver from ADR004 now takes `(repo, filePath)`, not only `repo`.
- Metrics roll up by each record's resolved org, not by the org that owns the repo.
- Fixtures must cover the central, per-service and hybrid-with-mirrors cases.
