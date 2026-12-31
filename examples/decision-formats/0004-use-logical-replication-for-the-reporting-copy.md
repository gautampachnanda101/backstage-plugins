---
status: accepted
date: 2026-06-08
template: itd
---

# Use logical replication for the reporting copy

## The Problem

Reports slow down the ledger database whenever finance runs them at month end.

## Options Considered

- Run reports on the primary and schedule them at night.
- **Replicate the ledger to a reporting database with logical replication.**
- Export to a warehouse every hour.

## Rationale

Logical replication gives finance data that is seconds old without load on the primary. A warehouse export adds a new product to run, and nightly scheduling does not help when people need a report during the day.

## Notes

Replication adds a slot on the primary, so the platform team watches its lag. Revisit if finance needs data from more than the ledger.
