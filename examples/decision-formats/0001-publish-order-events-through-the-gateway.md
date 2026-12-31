---
status: accepted
date: 2026-03-02
template: edgex
---

# Publish order events through the gateway

### Submitters

- Alice (Payments)
- Dave (Checkout)

## Change Log

- [pending](https://github.com/acme/architecture/pull/41) 2026-02-20
- [approved](https://github.com/acme/architecture/pull/41) 2026-03-02

## Referenced Use Case(s)

- [Customers see the state of an order within five seconds](https://github.com/acme/architecture/issues/17)

The design does not yet cover orders placed through the partner API.

## Context

Order state changes today reach other teams through nightly exports. The design is architecturally significant because every consumer depends on its shape, and a mistake here costs a migration in each of them.

## Proposed Design

Order events are published to the public gateway as server-sent events, one stream per customer.

- Services impacted: the order service, the gateway.
- New: an event stream route on the gateway and an event schema in the shared registry.
- API impact: one new read-only route, no change to existing routes.
- Configuration impact: a stream timeout setting on the gateway.
- Devops impact: the gateway needs sticky routing for open streams.

## Considerations

Polling was rejected because it multiplies requests for customers who watch an order. A message broker per customer was rejected because it needs a broker account for every browser. Open question, resolved: a stream is closed after thirty minutes and the client reconnects.

## Decision

Publish order events through the gateway as server-sent events. Partner orders are deferred to a later record.

## Other Related ADRs

- Use an API gateway for all public traffic
