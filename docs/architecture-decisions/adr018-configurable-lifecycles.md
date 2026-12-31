---
id: adrs-adr018
title: 'ADR018: Record lifecycles (statuses) are configuration, not code'
description: Statuses, their synonyms, categories and transitions are data supplied by config, orgs and templates
status: accepted
date: 2026-12-02
---

> **Decision:** Statuses and lifecycles are configuration. Code reasons only about five fixed status categories.

## Context

The first draft of the spec hard-coded these status lists:

- ADR: `proposed`, `accepted`, `rejected`, `deprecated`, `superseded`
- RFC: `draft`, `review`, `fcp`, `accepted`, `rejected`, `withdrawn`, `implemented`

Real organisations use other lifecycles. Some examples:

- `ratified`, `trial`, `on-hold`, `parked`
- "Approved by ARB"
- statuses in another language
- an RFC process with `pre-rfc` and `postponed`

Hard-coded lists would force code changes, and they would break metrics that count "accepted" by name.

## Decision

1. A **lifecycle** is data with this shape:
   `{ id, kind, statuses: [{ id, label, category, synonyms[], description? }], initial, transitions? }`.
2. Every status maps to one fixed **category**. The code, metrics, health checks and UI reason only
   about categories:

   | Category     | Meaning                                      |
   | ------------ | -------------------------------------------- |
   | `open`       | under discussion                             |
   | `accepted`   | decided or in force                          |
   | `rejected`   | declined, withdrawn, postponed               |
   | `retired`    | deprecated, obsolete, implemented-and-closed |
   | `superseded` | replaced by another record                   |

   The category list is the only fixed vocabulary.

3. **Built-in default lifecycles** (`adr-default`, `rfc-default`) reproduce the original lists. They are
   overridable data, not code paths.
4. Lifecycles come from four layers:

   - built-ins
   - `app-config` `decisionRecords.lifecycles`
   - org-unit settings (`lifecycle: <id>` per kind)
   - repo YAML scope (`lifecycle: <id>`)

   Resolution uses the normal precedence (ADR004/ADR013). A template may also declare a default
   lifecycle.

5. Status validation is dynamic. The processor checks `spec.status` against the record's resolved
   lifecycle. An unknown status becomes a warning (`UNKNOWN_STATUS`) with the lifecycle's `initial`
   status applied. It is never an ingestion failure.
6. The entity stores both the status id and its category: `spec.status`, `spec.statusCategory` and the
   label `decisions.backstage.io/status-category`. Search, filters and metrics use the category, so
   different lifecycles stay comparable across orgs.
7. Optional `transitions` let an org restrict status changes proposed through the authoring UI. Git
   edits are never blocked; disallowed transitions are flagged in Health.
8. Status colours in the UI are derived from the category, using AAA-contrast tokens (ADR017). The
   label always appears as text.

9. A template may bring a lifecycle of its own (`defaultLifecycle`) when its own documents use other status words (2026-12-31: `gareth-morgan`, `edgex`). The template that the parser finds in a record’s text chooses it, and configuration can name another with `defaults.templateLifecycles`. A folder’s or an org unit’s lifecycle still wins over both.

## Consequences

- `common` exposes `LifecycleRegistry` and `resolveStatus(lifecycle, raw)` instead of status enums.
- The JSON schema for the kinds validates `status` as a string. The enum check moves to the processor.
- Metrics formulas (spec 09) are expressed per category.
- The frontend loads lifecycles from `GET /lifecycles` and never hard-codes status names.
