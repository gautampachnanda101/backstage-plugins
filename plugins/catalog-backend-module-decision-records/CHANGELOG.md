# @gpachnanda/plugin-catalog-backend-module-decision-records

## 0.1.0

### Minor Changes

- 240ec41: Collect who comments on decision pull requests, for the engagement views: each pull request now lists its `commenters` (review and conversation comments per person), read from the review thread request with no extra request per comment. The new setting `decisionRecords.privacy.showLogins` (default `false`) also keeps the clear GitHub login next to each hash, so the views can name people.

### Patch Changes

- Updated dependencies [240ec41]
  - @gpachnanda/plugin-decision-records-node@0.1.0

## 0.0.2

### Patch Changes

- Add search keywords and an Install section with the exact command to each package, so the npm page says how to use it.
- Updated dependencies
  - @gpachnanda/plugin-decision-records-common@0.0.2
  - @gpachnanda/plugin-decision-records-node@0.0.2

## 0.0.1

### Patch Changes

- 49cf7fb: First release (0.0.1). ADRs and RFCs as catalog entities read from local git checkouts, the Decisions page with Explore, Dashboard, Health and Adoption, the record page, Tech Insights checks, and the organisation tree as its own plugin family. The Health tab shows the source control API usage (calls, failures, retries, rate limit left). A GitHub provider that reads repositories, commits, pull requests and reviews through the credentials Backstage already holds (a GitHub App for organisations, a read-only token for personal accounts). Pull requests can be opened by a dedicated GitHub App whose private key stays in HashiCorp Vault (Transit signing), or with the requesting user's own token. The catalog module's default export installs both the catalog module and the authoring module, and a restart scans again after a short delay. GitLab, Bitbucket and Azure DevOps providers, the propose-a-decision screen and Confluence publishing are not part of this release.
- Updated dependencies [49cf7fb]
  - @gpachnanda/plugin-decision-records-common@0.0.1
  - @gpachnanda/plugin-decision-records-node@0.0.1
