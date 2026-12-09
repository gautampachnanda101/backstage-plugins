# @gpachnanda/plugin-decision-records

## 0.1.0

### Minor Changes

- f032f13: The Dashboard and Adoption tabs now draw real charts: bar charts for status, findings, templates and lifecycles, and a line chart for records created per month. Each chart is plain SVG with a one-sentence summary and a "Show data table" button that gives the same numbers as a table, so nothing depends on seeing the drawing. Series differ by line style and marker shape as well as by position, and a month with no data is a gap, not a zero.
- dd87cf7: Show engagement, review waits, template compliance, links and impact in the UI, each with a text form: an Engagement panel and a Connections panel on every record, and Engagement and Quality as sub-pages of Decisions. Tech Insights gains the facts `participantCount`, `reviewerCount`, `commenterCount` and `hoursToFirstReview`.

  Accessibility fixes found by the new end-to-end tests: tables, chart tables and diagram sources that scroll sideways can now be reached and scrolled by keyboard, and the Explore page stacks its filters and results on a narrow screen instead of cutting the results off.

- dd87cf7: Add a Repository insights tab. It compares the CI pass rate and commits per week of every repository, and shows the pull request lead time, bus factor and hotspots of one repository. Each chart has a text form. Adds the `Gauge`, `StackedBar` and `Heatmap` charts and the `repositories()` client method.

### Patch Changes

- dd87cf7: Document the Engagement, Quality and Repository insights pages in the README and the user guide.
- Updated dependencies [dd87cf7]
- Updated dependencies [dd87cf7]
  - @gpachnanda/plugin-decision-records-common@0.1.0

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
