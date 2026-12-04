---
id: adrs-adr004
title: 'ADR004: Git is the source of truth; authoring modes with repo-level override'
description: Authoring modes readonly/pr/db, with git canonical and repo YAML taking precedence
status: accepted
date: 2026-12-02
---

> **Decision:** Git is the source of truth. Authoring modes are readonly, PR and DB-draft, with repo YAML taking precedence.

## Context

Teams want different authoring experiences, but decisions must be auditable and
reviewed through the normal code review process.

## Decision

Git is canonical. There are three authoring modes:

- `readonly`: records are only discovered and displayed.
- `pr`: a wizard renders a template and opens a pull request on GitHub, GitLab,
  Bitbucket or Azure DevOps.
- `db`: a draft staging area in the Backstage database. Drafts carry
  `spec.lifecycle: draft`, are labelled "not yet in git", and become canonical
  only through "export to git", which opens a PR. An accepted status is only ever
  read from git.

The effective settings are resolved with this precedence, highest first:

1. the repo's `.backstage/decisions.yaml`
2. the org-unit settings
3. `app-config` `decisionRecords.defaults`

A single resolver, `resolveRepoSettings()` in `-node`, is used by the scanner,
the authoring flow and the publishers.

## Consequences

- Every code path that reads settings must go through the resolver.
- DB drafts never appear in adoption metrics as accepted decisions.
