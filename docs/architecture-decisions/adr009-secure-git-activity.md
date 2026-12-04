---
id: adrs-adr009
title: 'ADR009: Secure git activity integration for PR, branch and comment metrics'
description: Collect git, PR, branch and review metrics with least privilege and data minimisation
status: accepted
date: 2026-12-02
---

> **Decision:** Git activity metrics (commits, PRs, branches, review counts) are collected securely and store no content.

## Context

Health and adoption metrics should reflect how decisions are actually made:
commits, pull requests, branches, review comments. This data is sensitive and
SCM APIs are rate-limited.

## Decision

A `GitActivityProvider` exists for each SCM. For each record path it collects:

- commits: authors and revision counts
- PRs: state, timings, reviewers, approvals
- unmerged branches and their age
- review threads: counts, participants, resolved vs open

Collection is incremental (per-repo `since` cursors) and driven by webhooks.

Security rules:

- Prefer GitHub App installation tokens and project/group access tokens.
  Default docs use no personal tokens.
- Use read-only scopes unless `pr` authoring is enabled.
- Secrets come only from config or env and never reach the DB or the frontend.
- Webhook signatures are verified (HMAC or token), and deliveries are deduplicated.
- Every read API is filtered through the permission framework and catalog
  visibility.
- Identities are stored as catalog user refs, or as hashed logins when no user
  ref resolves. Emails and comment bodies are never stored. Retention is
  configurable.
- Authoring and publish actions are audited through the Backstage `auditor`
  service.

## Consequences

- Metric granularity is limited to metadata, with no content analysis of comments.
- Each SCM needs its own webhook verification implementation and tests.
