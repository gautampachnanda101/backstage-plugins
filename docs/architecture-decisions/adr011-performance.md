---
id: adrs-adr011
title: 'ADR011: Performance is a design constraint at every layer'
description: Performance budgets and patterns applied throughout the suite
status: accepted
date: 2026-12-02
---

> **Decision:** Performance is a design constraint at every layer.

## Context

Large organisations may have thousands of repos and tens of thousands of
records. The plugin must not degrade the catalog or the SCM rate limits.

## Decision

### Scanning

- Incremental, with ETag/SHA skip.
- Bounded concurrency per host.
- Delta catalog mutations instead of full ones, where possible.
- Webhook-driven rather than polling-heavy.

### Parsing

- Single pass, with no repeated markdown parses.
- Pure functions, so results can be memoised by content hash.

### Database

- Indexed lookup columns.
- Batched writes.
- Cursor pagination on all list APIs.
- Metrics are pre-aggregated into daily snapshots rather than computed per
  request.

### Metrics APIs

- Read from snapshots, with short-TTL caching through the Backstage `cache`
  service.

### Frontend

- Lazy-loaded routes and charts.
- Server-side filtering and pagination.
- No unbounded catalog queries: use `fields` projections.

## Consequences

- Every list endpoint takes `limit` and `cursor`.
- Performance-sensitive functions get benchmark-style tests with large fixtures.
