---
id: adrs-adr001
title: 'ADR001: Keep a decision log in this repository'
description: All design decisions for the decision-records plugins are recorded as ADRs in this repo
status: accepted
date: 2026-12-02
---

> **Decision:** All design decisions live as ADRs in this repo, in Backstage’s ADR format.

## Context

The decision-records plugin suite is an open-source Backstage plugin suite, published from this repository (ADR025).
Contributors and reviewers need to know why the design is the way it is.

## Decision

Every significant design decision is recorded as an ADR in
`docs/architecture-decisions/`. The format follows the Backstage project's own
convention (`adrNNN-slug.md`, frontmatter with `id`, `title`, `description`),
plus `status` and `date` so the plugin can parse its own decision log as a
fixture. The overall design lives in `docs/design/decision-records.md`.

A decision that changes direction is never edited away. It is superseded by a
new ADR that references it.

## Consequences

- PRs that change architecture must add or supersede an ADR.
- The repo dogfoods the plugin: this directory is scanned by the dev app.
