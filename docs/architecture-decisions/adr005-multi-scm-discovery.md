---
id: adrs-adr005
title: 'ADR005: Multi-SCM auto-discovery via UrlReader, incremental scans and webhooks'
description: How repositories are discovered and scanned for decision records
status: accepted
date: 2026-12-02
---

> **Decision:** Discover repos from the catalog, legacy annotations, org-wide discovery and config, and scan them incrementally, driven by webhooks.

## Context

Any repo that gets added must be scanned automatically, across GitHub, GitLab,
Bitbucket and Azure DevOps, without hammering SCM rate limits.

## Decision

A catalog `EntityProvider` builds its repo set from four sources:

1. repos already in the catalog (`backstage.io/source-location`);
2. the legacy `backstage.io/adr-location` annotation;
3. org-wide discovery per SCM;
4. explicit app-config lists.

Scanning works as follows:

- Files are read with `UrlReaderService.search()`.
- Each repo's ETag/commit SHA is cached, and unchanged repos are skipped.
- SCM push webhooks, received through the events backend, trigger delta scans.
- Concurrency per SCM host is bounded.

## Consequences

- With no webhooks configured, freshness is bounded by the schedule interval.
- The scan state table must be kept small: one row per repo.
