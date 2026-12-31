---
status: accepted
date: 2026-05-12
template: arc42
---

# Architecture of the checkout service

## 1. Introduction and Goals

The checkout service takes a basket from the storefront and turns it into a paid order. The goals are to keep the payment step short and never to charge a customer twice.

## 2. Constraints

Card data never enters this service; it stays with the payment provider. The service runs on the shared Kubernetes platform and uses the company logging format.

## 3. Context and Scope

Shoppers use the storefront. The checkout service calls the payments API to take payment and the order service to create the order.

## 4. Solution Strategy

Keep the service stateless. Make every write idempotent by key. Let the payments API own all card handling.

## 5. Building Block View

The service has three blocks: the basket reader, the payment step and the order writer.

## 6. Runtime View

A shopper confirms the basket, the payment step calls the payments API with an idempotency key, and the order writer creates the order after payment succeeds.

## 7. Deployment View

The service runs as three replicas in each region behind the gateway.

## 8. Crosscutting Concepts

Idempotency keys, structured logging with a request id, and the shared money type are used in every block.

## 9. Architectural Decisions

- Idempotency keys on every write, because a retry must never charge twice.
- Server-side rendering of the cart, to keep the page fast on slow phones.

## 10. Quality Requirements

Payment confirmation completes within two seconds for ninety-five percent of requests.

## 11. Risks and Technical Debt

The payments API is a single point of failure for checkout. The cart renderer still has a legacy promotion call that is planned for removal.
