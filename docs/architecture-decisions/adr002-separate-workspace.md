---
id: adrs-adr002
title: 'ADR002: New decision-records workspace that interoperates with plugin-adr'
description: Build a new community-plugins workspace rather than extending workspaces/adr
status: accepted
date: 2026-12-02
---

> **Decision:** Build a new `decision-records` community workspace that interoperates with the existing plugin-adr.
>
> **Update:** [ADR025](adr025-publish-from-this-repository.md) changes where the packages are published and their scope. The interoperation with plugin-adr stands.

## Context

`backstage/community-plugins` already ships `workspaces/adr`
(`@backstage-community/plugin-adr*`). That plugin:

- is read-only and parses only MADR 2 and 3;
- attaches ADRs to entities through the `backstage.io/adr-location` annotation;
- has no RFCs, templates, authoring, org hierarchy, metrics or publishing.

The features this suite needs (first-class catalog kinds, RFCs, authoring,
metrics, publishing) would change that plugin's model at its foundations.

## Decision

Create a new workspace, `decision-records`, with packages
`@gautampachnanda101/plugin-decision-records*`. It interoperates with plugin-adr
in three ways:

- the scanner honors `backstage.io/adr-location`;
- the parser accepts every format plugin-adr accepts;
- a migration guide is shipped in `docs/`.

## Consequences

- Before contributing, we must open a "new plugin" proposal issue, wait out the
  14-day feedback window and get SIG acceptance.
- Two ADR plugins will co-exist in community-plugins, so the README must explain
  when to choose which.
