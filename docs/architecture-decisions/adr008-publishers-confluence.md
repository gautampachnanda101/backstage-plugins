---
id: adrs-adr008
title: 'ADR008: Publisher extension point, with Confluence as the first publisher'
description: Mirror decision records to external systems, automatically or on demand
status: accepted
date: 2026-12-02
---

> **Decision:** Publishers mirror records outward. Confluence is the first, as a read-only, never-deleting mirror.

## Context

Many organisations read decisions in Confluence. Git stays canonical
(ADR004), so Confluence is a read-only mirror.

## Decision

- `publisherExtensionPoint` accepts `DecisionRecordPublisher { id, publish, unpublish? }`.
- The first implementation is the module `decision-records-backend-module-confluence`.
- Auto mode upserts pages when a record changes.
- A manual "Publish" action is always available to users with
  `decisionRecords.record.publish`.
- The page tree is `Space > Org > Sub-org > Repo > Record`.
- Each page carries a "source of truth is git" banner and a backlink to Backstage.
- Publishing is idempotent: a content hash is stored in `publish_state`, and
  unchanged records are skipped.
- Pages are never deleted. Superseded or removed records get a banner instead.

### Several instances

An organisation may run more than one Confluence site, or keep one unit's records apart. Each instance is its own publisher id with `type: confluence`, so it has its own credentials, schedule, publish state and audit trail, and the single-instance configuration keeps working unchanged. Records are routed by org unit: an instance lists the units it serves and the instances with no list take the rest. A claimed unit's records never fall back to another instance, even while its own is switched off, because a unit is usually kept apart so that its records are not read elsewhere. Choosing by repository or by mirroring every record to every site was not chosen: the first repeats configuration in each repository, and the second cannot keep a unit's records apart.

## Consequences

- Edits made directly in Confluence are overwritten on the next publish.
- Publish failures feed into the health metrics.
