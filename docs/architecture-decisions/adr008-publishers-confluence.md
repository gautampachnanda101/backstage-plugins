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

## Consequences

- Edits made directly in Confluence are overwritten on the next publish.
- Publish failures feed into the health metrics.
