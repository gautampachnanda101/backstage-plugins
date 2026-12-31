---
id: adrs-adr033
title: 'ADR033: Topologue works with Tech Insights, search and org units when they are installed'
description: Optional modules inside the existing topologue packages, reached over HTTP, so nothing is required and nothing new is published
status: accepted
date: 2026-12-31
---

> **Decision:** Topologue's architecture data feeds Tech Insights (facts and checks), search (workspaces and their
> elements) and the org-units page (the workspaces a unit owns). Each is progressive enhancement: it appears when the
> other plugin is installed and changes nothing when it is not. The code lives inside the existing topologue packages,
> not in new ones, and the other plugins' packages are optional peer dependencies.

## Context

SPEC-13 TOPO-LINK-4 listed three integrations as planned. The owner chose to build all three, and chose to keep them
inside the existing packages. This repository's other integrations (decision records with Tech Insights and search) are
separate packages, which is simpler to build but needs a first publish by hand for each new package.

A Backstage backend module for another plugin (`tech-insights`, `search`) is a different `createBackendModule`, and it
cannot read the topologue plugin's database: each plugin has its own. The topologue plugin's own routes are the way in.

## Options considered

1. **New packages for each module.** The repository's pattern. Each needs a manual first publish.
2. **Modules inside `@gpachnanda/plugin-topologue-backend`, as subpath exports.** Nothing new to publish. The packages
   they need are optional peer dependencies, so a backend that does not add them loads none of them.
3. **Make the topologue plugin detect the other plugins itself.** Not possible for a backend extension point: only a
   module registered by the operator can use one.

## Decision

Option 2.

- **Entry points.** `@gpachnanda/plugin-topologue-backend/tech-insights` and `/search`, as `decision-records-node` already
  does for `/testUtils`. The main entry imports neither package.
- **How they reach the data.** The modules call the topologue backend's routes with a service token. Two routes accept a
  service credential (`/facts` and `/elements`) and everything else stays for users.
- **Org units.** The org-units page asks the topologue backend, with the user's own credentials, for the workspaces owned
  by the unit's groups, and shows nothing if it does not answer. The org-units package gains no dependency on topologue.
- **Who may call.** `/facts` and `/elements` accept any service principal, not only the two plugins that use them. What
  it sees is what the catalog lets it read. Restricting them to named plugins is possible later without changing the
  routes.
- **No invented facts.** Only what the manifest and the catalog hold becomes a fact. The manifest holds no rule results,
  so none are offered.
- **Bounds.** Every list is a page, an element list is cut at 500 for one workspace, five entities are read at once,
  and the organisation page asks about at most 50 units (ADR011).

## Consequences

- Nothing new needs publishing. The three topologue packages still need their first publish.
- An adopter who adds a module also installs the package it extends. Without it the backend cannot load the module, and Node names the package it could not find.
- A workspace with more than 500 elements is partly indexed. The text form on its tab still lists them all.
- Splitting a module into its own package later is possible without changing its code.
