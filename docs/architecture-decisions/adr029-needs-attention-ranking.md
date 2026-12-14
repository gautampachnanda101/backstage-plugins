---
id: adrs-adr029
title: 'ADR029: One ranked "fix these first" list for decisions, components and services'
description: A top ten per kind, ranked in a way the reader chooses, on the Dashboard and on its own tab
status: accepted
date: 2026-12-13
---

> **Decision:** The plugins rank what needs attention first: the ten ADRs, the ten RFCs, the ten components and the ten
> services that most need work. The reader chooses how to rank: by **failing checks** (the default), by a **weighted
> score**, or by **fixed rules**. Every row says why it is there. One endpoint and one list component serve the Dashboard
> summary and the full Attention tab.

## Context

The Health tab lists problems by type ("stale proposals", "no owner"), and the Quality tab sorts template compliance
worst first. Nothing ranks the things themselves, and nothing ranks components or services, whose repository facts exist
(ADR027) but are read one component at a time on their scorecards. A reader who has an hour cannot tell where to start.

## Options considered

1. **One fixed ranking.** Simple, but each organisation weighs problems differently, and a single rule hides why a thing
   is first.
2. **A weighted score only.** Nuanced, but weights are easy to dispute and a score alone does not say what to do.
3. **Three selectable rankings over the same facts.** The reader can see the same list the way they reason about it,
   and each row names the checks behind it.

## Decision

Option 3.

- **Failing checks** ranks by how many checks fail, then by their weight. It is the default because it is the easiest to
  explain.
- **Weighted score** ranks by the health score of a record (already configurable, MET-CFG-1) and by an equivalent
  repository score for components and services, with configurable weights.
- **Fixed rules** orders by a documented sequence of rules per kind, such as a failing build first.
- **Facts and thresholds** come from what the plugins already store: the record health checks, and the
  `repository-insights` entities (ADR020, ADR027). The backend does not call Tech Insights or source control, so the list
  does not depend on an optional module (ADR019). The repository thresholds default to those of the shipped Tech
  Insights checks and are configuration (ADR018).
- **Not ranked:** a component with no repository facts. The list says how many there are, and never treats a missing
  fact as a failure.
- **One implementation, two places:** the Dashboard shows the top ten of each kind, and the Attention tab shows the same
  component with filters, paging and a table form. The Health tab keeps its list grouped by problem, which answers a
  different question.

## Consequences

- A fourth read model sits next to health, engagement and impact, and must stay within ADR011 (paginated, bounded,
  computed from the stored snapshot).
- Three rankings mean three sets of tests per kind.
- The repository thresholds exist twice, in the Tech Insights checks and in the ranking. A test keeps the defaults equal.
