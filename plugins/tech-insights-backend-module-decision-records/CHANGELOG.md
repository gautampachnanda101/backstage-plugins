# @gpachnanda/plugin-tech-insights-backend-module-decision-records

## 0.2.4

### Patch Changes

- 333203b: Point each package's page on npm at the user guide: a link at the top of the readme.
- Updated dependencies [333203b]
  - @gpachnanda/plugin-decision-records-common@0.4.1

## 0.2.3

### Patch Changes

- Updated dependencies [b24c3d0]
- Updated dependencies [b24c3d0]
  - @gpachnanda/plugin-decision-records-common@0.4.0

## 0.2.2

### Patch Changes

- Updated dependencies [af12668]
- Updated dependencies [b88f634]
- Updated dependencies [f09b353]
  - @gpachnanda/plugin-decision-records-common@0.3.0

## 0.2.1

### Patch Changes

- d20f0c5: A record page now shows **Before and after** for an accepted decision: for each repository behind it, the pull requests merged a week and the median hours to merge, in the complete weeks before and after the decision date, with a caution that this shows change and not cause. Repository facts gain a weekly series of merged pull requests (`pullRequests.weekly`). `decisionRecords.metrics.pages.beforeAfter` replaces the caution. The weekly series is not offered to Tech Insights as a fact.
- Updated dependencies [d20f0c5]
  - @gpachnanda/plugin-decision-records-common@0.2.0

## 0.2.0

### Minor Changes

- dd87cf7: Show engagement, review waits, template compliance, links and impact in the UI, each with a text form: an Engagement panel and a Connections panel on every record, and Engagement and Quality as sub-pages of Decisions. Tech Insights gains the facts `participantCount`, `reviewerCount`, `commenterCount` and `hoursToFirstReview`.

  Accessibility fixes found by the new end-to-end tests: tables, chart tables and diagram sources that scroll sideways can now be reached and scrolled by keyboard, and the Explore page stacks its filters and results on a narrow screen instead of cutting the results off.

- dd87cf7: Add the `repositoryFactRetriever`, which gives each Component the facts of its repository (pull request flow, builds, branches, ownership by hash, hotspot paths) from the `repository-insights` resources, and four ready-made checks: `repoCiPassingCheck`, `repoPrFlowHealthyCheck`, `repoBusFactorCheck` and `repoNoStaleBranchesCheck`.

### Patch Changes

- Updated dependencies [dd87cf7]
- Updated dependencies [dd87cf7]
  - @gpachnanda/plugin-decision-records-common@0.1.0

## 0.1.0

### Minor Changes

- Ship `defaults.yaml`: a ready Tech Insights section that schedules the decision facts and adds six default checks (not stale, reviewed before merge, review not overdue, has an owner, complete, has required links). The install guide adds it with one step.

## 0.0.2

### Patch Changes

- Add search keywords and an Install section with the exact command to each package, so the npm page says how to use it.
- Updated dependencies
  - @gpachnanda/plugin-decision-records-common@0.0.2

## 0.0.1

### Patch Changes

- 49cf7fb: First release (0.0.1). ADRs and RFCs as catalog entities read from local git checkouts, the Decisions page with Explore, Dashboard, Health and Adoption, the record page, Tech Insights checks, and the organisation tree as its own plugin family. The Health tab shows the source control API usage (calls, failures, retries, rate limit left). A GitHub provider that reads repositories, commits, pull requests and reviews through the credentials Backstage already holds (a GitHub App for organisations, a read-only token for personal accounts). Pull requests can be opened by a dedicated GitHub App whose private key stays in HashiCorp Vault (Transit signing), or with the requesting user's own token. The catalog module's default export installs both the catalog module and the authoring module, and a restart scans again after a short delay. GitLab, Bitbucket and Azure DevOps providers, the propose-a-decision screen and Confluence publishing are not part of this release.
- Updated dependencies [49cf7fb]
  - @gpachnanda/plugin-decision-records-common@0.0.1
