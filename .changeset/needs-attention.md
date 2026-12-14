---
'@gpachnanda/plugin-decision-records': minor
'@gpachnanda/plugin-decision-records-backend': minor
---

Adds "Fix these first": the ten ADRs, RFCs, components and services that most need attention, on the Dashboard and on a new Attention tab. Choose how they are ranked: by failing checks (the default), by a weighted score, or by fixed rules. Every row says which checks it fails. The thresholds, weights, rule order, wording and default ranking are all configuration under `decisionRecords.metrics.attention`. A component with no repository data is counted as not ranked, never as a failure. The endpoint is `GET /metrics/attention`.
