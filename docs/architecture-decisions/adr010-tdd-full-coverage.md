---
id: adrs-adr010
title: 'ADR010: Test-driven development with 100% coverage'
description: Tests are written first and coverage thresholds are enforced at 100%
status: accepted
date: 2026-12-02
---

> **Decision:** Test-driven development with 100% coverage, enforced in CI.

## Context

This is an open-source plugin that volunteers will maintain, and regressions
are costly.

## Decision

- Development is test-driven: write the failing spec, then the implementation.
- Jest `coverageThreshold` is 100% for branches, functions, lines and statements
  across the workspace.
- Coverage excludes only pure re-export entry points (`src/index.ts`,
  `src/alpha.ts(x)`), `setupTests` files and `dev/` runners.
- Backend tests use `@backstage/backend-test-utils`. Frontend tests use
  `@backstage/frontend-test-utils` and `@backstage/test-utils`. HTTP integrations
  are tested against msw mocks.

## Consequences

- `yarn test:all` fails CI when coverage drops below 100%.
- Defensive code that cannot be reached must be removed, not ignored.
