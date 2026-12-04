---
id: adrs-adr012
title: 'ADR012: New backend system and new frontend system'
description: Target the current Backstage plugin systems, with legacy frontend exports for compatibility
status: accepted
date: 2026-12-02
---

> **Decision:** Use the new backend system, and the new frontend system first, with legacy frontend exports.

## Context

Backstage recommends the new backend and frontend systems for all new
development. The existing plugin-adr supports both frontend systems.

## Decision

- All backend packages use the new backend system only (`createBackendPlugin`,
  `createBackendModule`, extension points).
- The frontend uses the new frontend system as its primary API, exported from
  `/alpha`. Legacy `createPlugin` exports are kept for apps that have not
  migrated.

## Consequences

- There is no legacy backend support.
- The dev app is built on the new frontend system.
