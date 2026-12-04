---
'@gautampachnanda101/plugin-catalog-backend-module-decision-records': patch
'@gautampachnanda101/plugin-decision-records-backend': patch
'@gautampachnanda101/plugin-decision-records-common': patch
'@gautampachnanda101/plugin-decision-records-node': patch
'@gautampachnanda101/plugin-decision-records': patch
'@gautampachnanda101/plugin-org-units-backend': patch
'@gautampachnanda101/plugin-org-units-common': patch
'@gautampachnanda101/plugin-org-units': patch
'@gautampachnanda101/plugin-tech-insights-backend-module-decision-records': patch
---

First release (0.0.1). ADRs and RFCs as catalog entities read from local git checkouts, the Decisions page with Explore, Dashboard, Health and Adoption, the record page, Tech Insights checks, and the organisation tree as its own plugin family. The Health tab shows the source control API usage (calls, failures, retries, rate limit left). A GitHub provider that reads repositories, commits, pull requests and reviews through the credentials Backstage already holds (a GitHub App for organisations, a read-only token for personal accounts). Pull requests can be opened by a dedicated GitHub App whose private key stays in HashiCorp Vault (Transit signing), or with the requesting user's own token. The catalog module's default export installs both the catalog module and the authoring module, and a restart scans again after a short delay. GitLab, Bitbucket and Azure DevOps providers, the propose-a-decision screen and Confluence publishing are not part of this release.
