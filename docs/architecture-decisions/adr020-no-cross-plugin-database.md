---
id: adrs-adr020
title: 'ADR020: Plugins do not share a database; scan data lives on the entity'
description: Corrects the shared store service of SPEC-02; the catalog module and the backend plugin communicate through entities and HTTP
status: accepted
date: 2026-12-02
---

> **Decision:** Scan-derived data is carried on the catalog entity. The catalog module reads org units from the
> org-units plugin (ADR024) and org rules from the decision-records backend over their HTTP APIs with service credentials. No database is shared between plugins.
> This **supersedes the shared `DecisionRecordsStore` service** of SPEC-02 §7 and the module-to-store calls in SPEC-03.

## Context

SPEC-02 §7 defined `decisionRecordsStoreServiceRef` (scope `plugin`) so that the catalog module could read and
write scan state, warnings and git activity in the decision-records database. Backstage gives **each plugin its
own database**, and a plugin-scoped service created for the catalog plugin is constructed with the _catalog's_
database. The two sides would therefore see different data.

## Decision

1. **Entity is the contract.** The catalog module writes everything it derives from a record onto the entity:
   - `spec.warnings`: `[{ code, message }]` (parse and link warnings)
   - `spec.activity`: a bounded git activity summary (≤ 20 pull requests with counts and timings, commit count,
     last commit date, unmerged branches touching the file). It carries no identities beyond hashed or
     catalog-resolved refs, and no content (ADR009, ADR014). ADR026 adds the reviewers and commenters of each pull
     request to it, as hashes and counts, with the clear login only when `showLogins` is on.
   - `spec.statusHistory` is **not** stored; it is derived from git history when available.
2. **Module reads org data over HTTP.** The module calls `GET /api/org-units/internal/units` and
   `GET /api/decision-records/internal/org-rules` with a plugin-to-plugin token (`auth.getPluginRequestToken`). The backend allows only
   service principals on `/internal/*`.
3. **Module-local scan state.** Head SHA and emitted refs are cached in the module (in memory, optionally in the
   catalog plugin's own database through the module's `database` service). They are caches, not a source of truth.
4. **Backend plugin** owns org rules, custom lifecycles and templates, and metric snapshots. It
   computes metrics from catalog entities read through `catalogServiceRef`.
5. `DecisionRecordsStore` shrinks to `OrgDirectory { listOrgUnits, listOrgRules, getOrgSettings }`, with an HTTP
   implementation in the module and a database implementation in the backend.

## Consequences

- Entities grow by a few kilobytes; activity is capped and re-emitted only when it changes.
- Record pages need no extra backend call for warnings or activity.
- Search and the catalog UI can filter on these fields without joining across plugins.
