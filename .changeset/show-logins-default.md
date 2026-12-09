---
'@gpachnanda/plugin-catalog-backend-module-decision-records': minor
'@gpachnanda/plugin-decision-records-backend': minor
---

`decisionRecords.privacy.showLogins` now defaults to `true`, so the engagement views name people by their GitHub login instead of "Unmapped person". Set it to `false` to keep only hashes. Activity stored while it was off stays unnamed until the next full scan.
