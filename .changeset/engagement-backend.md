---
'@gpachnanda/plugin-decision-records-backend': minor
'@gpachnanda/plugin-decision-records-common': minor
'@gpachnanda/plugin-catalog-backend-module-decision-records': minor
---

Engagement endpoints: `GET /metrics/engagement` (one row per record: pull requests, comments, who reviewed and commented, hours to first review), `GET /records/:kind/:namespace/:name/engagement`, and `GET /metrics/contributors`, all paginated (limit 1 to 100) and filterable by organisation unit. `GET /about` now reports `showLogins`. People appear by their catalog display name, or by login only when `decisionRecords.privacy.showLogins` is on; otherwise as "Unmapped person" with a short hash. To make this possible the catalog module now writes the reviewers and commenters of each pull request onto the record's `spec.activity.prs` (hashes and counts, at most 20 each).

Review SLAs and template compliance: `GET /metrics/sla` lists the open decision pull requests with how long each has waited against its limit (ok, at risk, breached), with a call to action; `GET /metrics/compliance` lists the records that do not follow their template, naming the missing sections, with an action for each. Limits and thresholds are configured under `decisionRecords.metrics.reviewSla`, `.compliance` and `.actions`.

Links between records: `GET /metrics/links` gives, per record, the links in and out by relation (supersedes, implements, relates to, decides for), the length of its supersede chain, and flags for records with no links, accepted RFCs that no ADR carries out, and broken links, each with an action. `GET /records/:kind/:namespace/:name/links` returns the records and things within two links.

Impact index: `GET /metrics/impact` ranks every ADR and RFC by an explained score from 0 to 100, built from seven factors that each show their points: reach, adoption, implementation, durability, engagement, timeliness and review before merge. The weights (which must add up to 100) and the caps are configured under `decisionRecords.metrics.impact`. Each record also gets a percentile and a band among records of its kind. It is an indicator to read with the record, not a verdict.
