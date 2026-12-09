---
id: adrs-adr026
title: 'ADR026: Engagement metrics, with GitHub logins shown only when an organisation opts in'
description: Per-record and company-wide engagement views, and the one setting that lets them show who commented and reviewed
status: accepted
date: 2026-12-05
---

> **Decision:** The plugins show how people engage with decisions: for each ADR and RFC its repository, its pull
> requests, who reviewed and commented, how many comments, and how fast the first review came. Names are **on by
> default**. An organisation switches off `decisionRecords.privacy.showLogins` to keep only hashes.
> Comment text, emails and diffs are never stored. This **narrows ADR009**: it keeps "metadata only" but no longer
> says that a login is never stored in clear.

## Context

Dashboards say that 9 decision pull requests are open and carry 1,788 review comments. A reader cannot tell which
decisions those are, in which repositories, who wrote the comments, or whether a decision got real discussion or none.
Engagement per record and per person answers those questions.

ADR009 and spec rules NODE-ACT-1 to NODE-ACT-3 hash every SCM login, and show a person only when a catalog User carries
a matching login annotation. That is the safe default for organisations whose staff would object to being counted by
name. The owner of this deployment asked for raw logins in engagement views.

## Options considered

1. **Hashes and mapped users only (the current rule).** Safe, but unmapped people show as anonymous hashes, which does not
   answer "who commented".
2. **Always store and show raw logins.** Answers the question, but removes protection from every adopter without asking
   them, and conflicts with ADR009.
3. **Raw logins behind an opt-in setting, off by default.** Answers the question where it is wanted, and leaves every
   other deployment as it was.

## Decision

Option 3.

- **Setting:** `decisionRecords.privacy.showLogins` (boolean, default `true`). When it is `false`, logins are
  hashed, and a person is named only when a catalog User maps to them (NODE-ACT-1, NODE-ACT-2).
- **When it is `true` (the default):** the catalog module also stores the clear login next to the hash, for the author, the reviewers
  and the commenters of each decision pull request. The engagement views show the login, and show the catalog User's
  name when one maps to it. The hash stays the stable key, so switching the setting off later hides the names again
  without losing the counts.
- **Where it lives:** the backend only reads catalog entities (ADR020), so the catalog module writes the reviewers and
  commenters of each pull request onto the entity, in `spec.activity.prs[]`: the hash, the optional login and the
  counts, at most 20 per pull request. With `showLogins` off the entity holds hashes only; with it on (the default), anyone who can
  read the catalog entity can read the logins. An owner who does not want that sets it to `false`.
- **Never stored:** comment bodies, emails, diff content (NODE-ACT-3 is unchanged).
- **What is collected:** per pull request, who commented (review comments and conversation comments, counted per
  person), who reviewed and whether they approved, how many threads are open, and the time to the first review. The
  commenters come from the same GraphQL request that already reads the review threads, so no request is added per
  comment (ADR011).
- **Views:** a per-record Engagement panel, an Engagement table across all records (paginated, filterable by organisation
  and repository), a Top contributors view, and engagement facts for Tech Insights. Every view has a text form (ADR017).
- **Also decided here, for the same views:** configurable review SLAs for open pull requests (`metrics.reviewSla`, per
  kind and per organisation unit); a compliance view of records that do not follow their template, with a call to
  action for each; link and dependency metrics over RFCs, ADRs and the things they decide about; and an impact index
  with every factor shown. The index has no single industry standard behind it, so it is built from signals that
  established practice already uses (traceable links, durability without supersession, time to first review, review
  before merge, fan-in of the link graph), its weights are configurable, and the UI says it is an indicator and not a
  verdict. The rules are in SPEC-09 §4a to §4e.
- **Access:** the views need the same read permission as the rest of the decision records. With `showLogins` off, they
  show no names at all.

## Consequences

- The deployment owner decides, once, whether people are named. The choice is visible in `GET /about`, so the UI can say
  "names are hidden" instead of showing an empty column.
- Stored activity grows by a login per participant, which stays small, and is cleaned up by the existing retention
  setting `privacy.retentionDays`.
- Turning the setting on stores clear logins for activity collected from then on. Older stored activity has hashes only
  until the next full scan of that repository.
- Anyone who adopts the packages and turns the setting on is responsible for telling their staff, and for their own
  data-protection rules. The user guide says so.
- ADR009 remains in force for everything it says about least privilege, incremental collection and not storing content.

## Revisit when

An organisation needs per-person opt-out, or a regulator asks for logins to be pseudonymised in the views while still
stored.
