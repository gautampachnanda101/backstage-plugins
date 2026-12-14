---
'@gpachnanda/plugin-catalog-backend-module-decision-records': minor
---

Leaves out files that only say "Moved to ..." or "has become a proposal". They used to appear as records with an invented status and template. The check needs a short body that starts like a redirect, so a short real record is kept. Turn it off, or change the limit and patterns, with `decisionRecords.scan.stubs`.
