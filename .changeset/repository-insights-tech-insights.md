---
'@gpachnanda/plugin-tech-insights-backend-module-decision-records': minor
---

Add the `repositoryFactRetriever`, which gives each Component the facts of its repository (pull request flow, builds, branches, ownership by hash, hotspot paths) from the `repository-insights` resources, and four ready-made checks: `repoCiPassingCheck`, `repoPrFlowHealthyCheck`, `repoBusFactorCheck` and `repoNoStaleBranchesCheck`.
