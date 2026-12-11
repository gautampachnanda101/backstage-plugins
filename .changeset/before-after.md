---
'@gpachnanda/plugin-decision-records': minor
'@gpachnanda/plugin-decision-records-backend': minor
'@gpachnanda/plugin-decision-records-common': minor
'@gpachnanda/plugin-catalog-backend-module-decision-records': minor
'@gpachnanda/plugin-tech-insights-backend-module-decision-records': patch
---

A record page now shows **Before and after** for an accepted decision: for each repository behind it, the pull requests merged a week and the median hours to merge, in the complete weeks before and after the decision date, with a caution that this shows change and not cause. Repository facts gain a weekly series of merged pull requests (`pullRequests.weekly`). `decisionRecords.metrics.pages.beforeAfter` replaces the caution. The weekly series is not offered to Tech Insights as a fact.
