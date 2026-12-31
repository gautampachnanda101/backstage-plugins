---
status: accepted
date: 2026-04-14
template: gareth-morgan
---

# [0002] Rate-limit public APIs at the gateway

## Status

Active, agreed at the architecture forum on 14 April 2026.

## Context

Two partner integrations sent bursts that slowed checkout for everyone. Each service has its own limiter, so the limits differ and nobody can say what a partner is allowed to send.

## Decided Approach

Apply one rate limit per API key at the gateway, with a limit set per plan. Services keep a coarse safety limit of their own and no longer try to be fair between callers.

## Consequences

Partners get one predictable limit and a clear error. The gateway becomes the place where limits are changed, so it needs a runbook. Internal calls are not limited by this decision.

## Governance

The gateway reports how many calls it refuses per key and per plan. The platform team reviews the figures monthly and checks in each service review that no service adds a limiter of its own.

## Options Analysis

Three options were compared: limits in each service, limits at the gateway, and limits in a service mesh. The gateway fits best on ease of implementation and timescales. The mesh has more strategic value and is much slower to deliver.
