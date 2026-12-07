---
'@gpachnanda/plugin-decision-records-node': minor
'@gpachnanda/plugin-catalog-backend-module-decision-records': minor
---

The catalog module reads each repository that a Component points to and writes its facts (pull request flow, builds, branches, ownership by hash, the files that change most) on a `repository-insights` Resource. It reads an unchanged repository again only after 24 hours, never more than 200 repositories per run, and keeps the previous facts when one fails. Settings are under `techInsights.repositoryInsights`; `enabled: false` turns it off. An optional `quality` reader adds coverage and the quality gate from SonarQube or Codecov when a URL and a token are set. `ScmProvider` gains the optional `getInsightsFingerprint` and `getRepositorySnapshot`.
