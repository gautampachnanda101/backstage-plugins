---
id: adrs-adr006
title: 'ADR006: Org and sub-org hierarchy as Group entities, managed in UI or YAML'
description: Org units are catalog Groups; YAML definitions win over UI-created ones
status: accepted
date: 2026-12-02
---

> **Decision:** Org units are catalog Groups, managed in the UI or in YAML, and YAML wins on conflict.

## Context

Metrics and navigation need an org → sub-org → team tree. Some companies manage
their org tree as code. Others want admins to create units in the UI.

## Decision

- Org units created in the admin UI are stored in the plugin DB and emitted by an
  `OrgEntityProvider` as `Group` entities (type `org`, `sub-org` or `team`, with
  `parent` and `children`).
- Group entities defined in YAML are honored as well. If both define the same
  entity ref, the YAML definition wins.
- Repos are mapped to orgs in this order: repo YAML → the owning Component's
  group ancestry → app-config mapping rules.

## Consequences

- Managing org units requires the `decisionRecords.org.manage` permission.
- Metric rollups walk the Group parent chain, so that chain is cached for each
  metrics computation.
