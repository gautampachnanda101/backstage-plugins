---
id: adrs-adr024
title: 'ADR024: The organisation tree is its own plugin family'
description: Org units move out of decision-records into org-units, org-units-backend and org-units-common; other plugins read the tree over HTTP
status: accepted
date: 2026-12-04
---

> **Decision:** The organisation tree is owned by a plugin family of its own (`org-units`, `org-units-backend`,
> `org-units-common`) with its own database, REST API, permission, sidebar entry and `orgUnits.units`
> configuration. Decision records read the tree over HTTP and keep only the mapping rules that say which
> repositories belong to which unit. This **changes ADR006** (where org units live) and **extends ADR020**.

## Context

Org units were created in the decision-records backend and edited on a tab of the Decisions page. The tree is
useful to more than decisions (ownership, other scorecards, other kinds of record), and a decisions-only tab
would stop other plugins from using it. The monorepo publishes several plugins, and each can become a community
plugin by itself.

## Decision

1. **Owner.** `org-units-backend` owns the `org_units` table, the `/api/org-units` API and the
   `orgUnits.manage` permission. `org-units` is the frontend: a page at `/organisations` with its own sidebar
   entry (as Notifications has), showing the tree as a picture and as text (CNV-A11Y-9).
2. **Configuration.** Units declared under `orgUnits.units` in app-config always win over units created in the
   UI (same id), and cannot be edited in the UI.
3. **Consumers read over HTTP.** The decision-records backend and the catalog module call the org-units
   plugin with a plugin-to-plugin token (`auth.getPluginRequestToken`); no database is shared (ADR020).
   `GET /api/org-units/internal/units` accepts service principals only.
4. **Rules stay with decisions.** Org rules (repository mapping) and per-unit decision settings stay in the
   decision-records backend, keyed by unit id. A rule for a unit the org-units plugin does not list is refused; when
   the plugin is absent or down the tree is empty, so no rule can be added until it is back.
5. **Optional.** Without the org-units plugin installed, decision records still work; the tree is empty and
   metrics are company-wide.
6. **Not in 0.0.1.** Reading catalog `Group` entities as a fallback source of units is not built yet.

## Consequences

- One more backend and frontend package to install for organisation-level metrics.
- `decisionRecords.orgs` is gone; use `orgUnits.units`.
- The catalog module emits a `Group` entity for each unit it reads.
