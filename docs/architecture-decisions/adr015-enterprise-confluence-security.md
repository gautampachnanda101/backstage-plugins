---
id: adrs-adr015
title: 'ADR015: Enterprise-grade security for Confluence publishing'
description: Credential, permission, content-safety, confidentiality and audit controls for the Confluence publisher
status: accepted
date: 2026-12-02
---

> **Decision:** Enterprise Confluence security: scoped service account, space allowlist, private records fail closed, no macro injection.

## Context

The Confluence publisher (ADR008) copies decision records out of git into a
system with a different access model. Enterprise security teams will ask four
things:

- Can private-repo content leak to a wider Confluence audience?
- What can the publishing identity do if it is compromised?
- Can repo content inject macros or scripts into Confluence?
- Is every publish attributable?

This ADR applies the ADR014 posture to Confluence. Where it overlaps with
ADR008, this ADR wins.

## Decision

### 1. Credentials

| Deployment             | Default credential                                                                                           | Notes                                                                                                           |
| ---------------------- | ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| Confluence Cloud       | **Atlassian service account** with an **OAuth 2.0 client credentials** credential, or a **scoped API token** | Scopes are listed below the table. No classic unscoped tokens. Token expiry ≤ 1 year, with dual-token rotation. |
| Confluence Data Center | **Dedicated service user** with a PAT that has an enforced expiry, or OAuth 2.0 (DC 8.x+)                    | The user is a member of no groups beyond what publishing needs.                                                 |

Scopes for the Cloud service account, as Atlassian's API definitions name them
(not yet verified against a live site): `read:space:confluence`,
`read:page:confluence`, `write:page:confluence`,
`read:attachment:confluence`, `write:attachment:confluence`,
`read:content-details:confluence`, `read:label:confluence`,
`write:label:confluence`, `write:content.restriction:confluence`,
`read:group:confluence` and `read:content.permission:confluence`. None of them
deletes content.

The user-consent flow (OAuth 2.0 3LO) is not used: publishing runs on a
schedule with no user present, and 3LO's rotating refresh token would have to be
stored.

- No personal user tokens.
- Secrets follow the ADR014 rules: supplied through a secret manager, never in
  the DB, logs or frontend, and redacted from errors.

### 2. Least privilege in Confluence

- The service identity gets **Add/Edit page + Add labels + Restrictions**
  **only in the configured spaces**. It has no space-admin or site-admin rights
  and no delete permission.
- The publisher **never deletes** pages (ADR008). Retired records receive a
  banner instead.
- **Space allowlist**: publishing to any space not listed in
  `decisionRecords.publishers.confluence.spaces` is refused server-side, even if
  repo YAML asks for it. Repo YAML can choose only among allowlisted spaces.

### 3. Confidentiality: never widen the audience

- Records are classified by their **source repo visibility**: `public`,
  `internal` or `private`.
- `private` records are **not published by default**. The owner of the Backstage
  installation turns it on in app-config (`privateRepos.publish`); an org unit
  can only turn it off for itself. The pages are then limited in one of two
  ways, which the owner chooses:
  - **groups** (default): each page is restricted to the Confluence groups named
    for the org unit, else for the publisher. They are configured, not derived
    from the repository's SCM teams, so keeping them in step is the owner's job.
  - **space**: no page restriction, so the space's own permissions decide who
    reads. For a space that is already restricted.
- The publisher applies **page restrictions on create and verifies them on
  every update**. If restrictions are found removed or widened, publishing
  stops for that page, an audit event is raised and the health check fails
  (fail-closed).
- A manual publish requires `decisionRecords.record.publish` **and** read access
  to the source repo (ADR014 §3 mirroring).
- Org- and global-level **kill switches** (`enabled: false`) take effect
  immediately. In-flight jobs abort.

### 4. Content safety

- Markdown is converted to Confluence **storage format** by an allowlist
  renderer:
  - every text node is escaped;
  - no raw HTML passes through;
  - link schemes are limited to `http`, `https` and `mailto`;
  - only images from allowlisted hosts are included.
- **Macro injection is blocked.** Generated pages use only a fixed set of
  plugin-owned macros (status lozenge, info panel, table of contents), whatever
  the repo content contains. Text that looks like wiki markup or
  `<ac:structured-macro>` is escaped.
- Labels are derived from tags. They are normalised to lowercase `[a-z0-9-_]`
  and length-capped.

### 5. Integrity and drift

- Each page stores the content hash and git SHA in page properties (ADR008
  idempotency).
- **Manual edits in Confluence are detected** by comparing the page version
  with the version last published. The default `onDrift: overwrite-and-audit`
  restores git content and records an audit event. Alternatively,
  `onDrift: stop` leaves the page untouched and flags it in Health.
- Optionally, page **edit restrictions** are set to the service account only,
  so the mirror cannot drift.

### 6. Network, resilience, audit

- Egress goes only to the configured Atlassian base URL. Custom CA, mTLS and
  proxy are supported, and the plugin works with Atlassian IP allowlisting
  (static egress IPs documented).
- `429` and `Retry-After` are honoured, with bounded concurrency per site, a
  circuit breaker, and a dead-letter state that is visible in Health.
- Every publish, skip, drift, restriction change and failure emits an
  **`auditor`** event: actor (system for auto, the user for manual), record ref,
  space, page id, version, git SHA and result.
- A data-residency note in the docs covers the fact that publishing copies
  content into the Atlassian tenant's region.

### 7. Assurance

The 100% coverage gate (ADR010) includes these security tests:

- escaping and macro-injection fixtures
- space-allowlist refusal
- private-record refusal
- restriction verification and fail-closed behaviour
- drift handling
- token redaction

All of them run against an msw Confluence mock.

## Consequences

- Publishing private-repo records needs deliberate admin setup. That is the
  intended friction.
- Restriction verification adds one API call per update. It is batched, and
  skipped when content is unchanged, to respect ADR011.
