---
status: proposed
date: 2026-09-23
template: gig-cymru
---

# Keep customer documents in regional object storage

!!! info

    **Status**: Proposed

    **Updated**: 2026-09-23

## Summary

Customer invoices and contracts are stored in one object store in a single region. This record proposes one store per customer region, so documents stay where the customer is.

## Drivers

* Two enterprise customers now require that documents stay inside their region.
* Download times from the current region are poor for customers far away.
* The current approach cannot show where a given document is kept.

## Options

### One store for everyone

Keep the single store and add a contract promise.

### One store per region

Create a store in each region and route by customer.

## Options Analysis

Cost, resilience and operational effort were compared.

### One store for everyone

Cheapest to run. It cannot meet the two customer requirements, so it fails the main driver.

### One store per region

Costs more and needs a routing rule for each customer. It meets the requirements and improves download times.

## Recommendation

Create one store per region and route each customer to their region by account setting.

### Consequences

Each region needs its own backup and key management. Moving a customer between regions becomes a planned migration.

### Confirmation

A monthly report lists every document with its region. The report is checked against each customer's setting.

## More Information

See the data residency requirements held by the compliance team.
