---
id: adrs-adr003
title: 'ADR003: ADR and RFC are first-class catalog kinds'
description: Model decision records as catalog entities with relations
status: accepted
date: 2026-12-02
---

> **Decision:** ADRs and RFCs are first-class catalog kinds (`ADR`, `RFC`) with bidirectional relations.

## Context

Decision records need search, ownership, tags, labels and links to Components,
Systems, Domains, APIs, Groups and each other. The catalog already provides all
of these, along with permissions and the relations graph.

## Decision

Introduce two kinds under `apiVersion: decisions.backstage.io/v1alpha1`:
`ADR` and `RFC`.

- The `spec` holds `number`, `status`, `owner`, `org`, `date`, `reviewBy`,
  deciders/consulted/informed, `supersedes`, `relatesTo`, `decisionFor`,
  `implementsRfc` (ADR only) and `completeness`.
- A catalog processor emits bidirectional relations: `ownedBy/ownerOf`,
  `supersedes/supersededBy`, `decisionFor/hasDecision`, `relatesTo`,
  `implements/implementedBy` and `partOfOrg/hasRecord`.
- Tags and labels use the standard `metadata.tags` and `metadata.labels`.
- An optional controlled vocabulary (`decisionRecords.taxonomy`) makes the
  processor warn on unknown tags.

Status values:

- ADR: `proposed | accepted | rejected | deprecated | superseded`
- RFC: `draft | review | fcp | accepted | rejected | withdrawn | implemented`

## Consequences

- Kinds are `v1alpha1` until the schema is stable, and breaking changes need a
  new apiVersion.
- Broken refs become processing warnings, never failures, so one bad link cannot
  block ingestion.
