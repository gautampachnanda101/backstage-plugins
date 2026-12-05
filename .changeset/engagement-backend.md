---
'@gpachnanda/plugin-decision-records-backend': minor
'@gpachnanda/plugin-decision-records-common': minor
'@gpachnanda/plugin-catalog-backend-module-decision-records': minor
---

Engagement endpoints: `GET /metrics/engagement` (one row per record: pull requests, comments, who reviewed and commented, hours to first review), `GET /records/:kind/:namespace/:name/engagement`, and `GET /metrics/contributors`, all paginated (limit 1 to 100) and filterable by organisation unit. `GET /about` now reports `showLogins`. People appear by their catalog display name, or by login only when `decisionRecords.privacy.showLogins` is on; otherwise as "Unmapped person" with a short hash. To make this possible the catalog module now writes the reviewers and commenters of each pull request onto the record's `spec.activity.prs` (hashes and counts, at most 20 each).
