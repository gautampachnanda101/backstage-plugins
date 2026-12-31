# @gpachnanda/plugin-catalog-backend-module-decision-records

## 0.6.1

### Patch Changes

- 333203b: Point each package's page on npm at the user guide: a link at the top of the readme.
- Updated dependencies [333203b]
  - @gpachnanda/plugin-decision-records-common@0.4.1
  - @gpachnanda/plugin-decision-records-node@0.4.1

## 0.6.0

### Minor Changes

- b24c3d0: read a record's status with the lifecycle of its template. A record in the Gareth Morgan layout that says `ACTIVE`, or an EdgeX one that says `approved`, is now read as accepted. Before, the status of such a record was read with the default ADR statuses and came out as `proposed`. The template that the text turns out to be chooses the lifecycle, in a central repository and in a component repository alike. To use other statuses with a template, name them in `decisionRecords.defaults.templateLifecycles` (a template id to a lifecycle id); a folder's or an org unit's own lifecycle still wins.

### Patch Changes

- Updated dependencies [b24c3d0]
- Updated dependencies [b24c3d0]
  - @gpachnanda/plugin-decision-records-common@0.4.0
  - @gpachnanda/plugin-decision-records-node@0.4.0

## 0.5.1

### Patch Changes

- a9fa280: build against Backstage 1.58.0. The three backend packages now depend on `@backstage/plugin-catalog-node` 4, which Backstage 1.58 uses, so install them in an app on Backstage 1.58.
- Updated dependencies [5a30ae4]
- Updated dependencies [56cc99d]
  - @gpachnanda/plugin-decision-records-common@0.3.1

## 0.5.0

### Minor Changes

- af12668: A record can name the cryptographic algorithms it chose with `crypto` front matter, and a proposed record can set it.
- c931292: The decisions in the folder that a component names with `backstage.io/adr-location` are now decisions for that component, so they show on its Decisions tab without a `decision-for` in each record.
- f09b353: Publish records through publisher modules: new publishing endpoints and scheduled publishing. Entities now record their repository's visibility; unknown counts as private.

### Patch Changes

- 571be75: A failing record or diagram no longer stops the others, at ingestion or publishing, and the log names the file and
  a short cause without repeating its content. A diagram image Confluence rejects is shown as its source.
- 6186f2b: the GitHub provider checks what the user's token or the authoring App can write, not only whether an App exists.
- 0e8a835: the GitHub provider reports whether it can open pull requests.
- Updated dependencies [bcb0e93]
- Updated dependencies [6315f47]
- Updated dependencies [af12668]
- Updated dependencies [571be75]
- Updated dependencies [6186f2b]
- Updated dependencies [0e8a835]
- Updated dependencies [91ab738]
- Updated dependencies [b88f634]
- Updated dependencies [f09b353]
  - @gpachnanda/plugin-decision-records-node@0.3.0
  - @gpachnanda/plugin-decision-records-common@0.3.0

## 0.4.2

### Patch Changes

- 3563abe: Sort strings with an explicit code-unit comparator where the order feeds a hash, a stored reference or a date. The order is the same as before; it no longer depends on a default that a reader has to know.

## 0.4.1

### Patch Changes

- f0ba779: Keeps the records of a repository when the listing of its organisation fails. Before, one failed listing (a rate limit, an outage) made every repository of that organisation look deleted, and all their records left the catalog until the next scan. Now a failed listing changes nothing, and a repository is removed only when a complete listing no longer has it.

## 0.4.0

### Minor Changes

- 71de85b: Leaves out files that only say "Moved to ..." or "has become a proposal". They used to appear as records with an invented status and template. The check needs a short body that starts like a redirect, so a short real record is kept. Turn it off, or change the limit and patterns, with `decisionRecords.scan.stubs`.

## 0.3.1

### Patch Changes

- 5b6560b: Fixes found by running the demo image. The organisation and sort selects of the Engagement page now sit in one aligned row. Fenced code blocks in a record are boxed and can be scrolled with the keyboard. Template files such as `adr-template.md` and `adr000-template.md` are no longer read as decisions. The default template no longer overrides detection, so a record laid out differently from the Rust or MADR template is no longer scored against it and shown at 0% complete. Two RFC templates were added so that real layouts are recognised: `rfc-rust-legacy` for the Rust layout before 2018 and `rfc-proposal` for free-form proposals such as Kotlin KEEPs.
- Updated dependencies [5b6560b]
  - @gpachnanda/plugin-decision-records-common@0.2.1

## 0.3.0

### Minor Changes

- d20f0c5: A record page now shows **Before and after** for an accepted decision: for each repository behind it, the pull requests merged a week and the median hours to merge, in the complete weeks before and after the decision date, with a caution that this shows change and not cause. Repository facts gain a weekly series of merged pull requests (`pullRequests.weekly`). `decisionRecords.metrics.pages.beforeAfter` replaces the caution. The weekly series is not offered to Tech Insights as a fact.

### Patch Changes

- Updated dependencies [d20f0c5]
  - @gpachnanda/plugin-decision-records-common@0.2.0
  - @gpachnanda/plugin-decision-records-node@0.2.1

## 0.2.0

### Minor Changes

- dd87cf7: Engagement endpoints: `GET /metrics/engagement` (one row per record: pull requests, comments, who reviewed and commented, hours to first review), `GET /records/:kind/:namespace/:name/engagement`, and `GET /metrics/contributors`, all paginated (limit 1 to 100) and filterable by organisation unit. `GET /about` now reports `showLogins`. People appear by their catalog display name, or by login only when `decisionRecords.privacy.showLogins` is on; otherwise as "Unmapped person" with a short hash. To make this possible the catalog module now writes the reviewers and commenters of each pull request onto the record's `spec.activity.prs` (hashes and counts, at most 20 each).

  Review SLAs and template compliance: `GET /metrics/sla` lists the open decision pull requests with how long each has waited against its limit (ok, at risk, breached), with a call to action; `GET /metrics/compliance` lists the records that do not follow their template, naming the missing sections, with an action for each. Limits and thresholds are configured under `decisionRecords.metrics.reviewSla`, `.compliance` and `.actions`.

  Links between records: `GET /metrics/links` gives, per record, the links in and out by relation (supersedes, implements, relates to, decides for), the length of its supersede chain, and flags for records with no links, accepted RFCs that no ADR carries out, and broken links, each with an action. `GET /records/:kind/:namespace/:name/links` returns the records and things within two links.

  Impact index: `GET /metrics/impact` ranks every ADR and RFC by an explained score from 0 to 100, built from seven factors that each show their points: reach, adoption, implementation, durability, engagement, timeliness and review before merge. The weights (which must add up to 100) and the caps are configured under `decisionRecords.metrics.impact`. Each record also gets a percentile and a band among records of its kind. It is an indicator to read with the record, not a verdict.

- dd87cf7: The catalog module reads each repository that a Component points to and writes its facts (pull request flow, builds, branches, ownership by hash, the files that change most) on a `repository-insights` Resource. It reads an unchanged repository again only after 24 hours, never more than 200 repositories per run, and keeps the previous facts when one fails. Settings are under `techInsights.repositoryInsights`; `enabled: false` turns it off. An optional `quality` reader adds coverage and the quality gate from SonarQube or Codecov when a URL and a token are set. `ScmProvider` gains the optional `getInsightsFingerprint` and `getRepositorySnapshot`.
- dd87cf7: `decisionRecords.privacy.showLogins` now defaults to `true`, so the engagement views name people by their GitHub login instead of "Unmapped person". Set it to `false` to keep only hashes. Activity stored while it was off stays unnamed until the next full scan.

### Patch Changes

- dd87cf7: Repository insights now reach the catalog: each `repository-insights` Resource carries the location annotations the catalog requires, and the module logs how many repositories it wrote. A component whose source location is not a supported repository (for example the demo's `local://`) falls back to its `github.com/project-slug`. The local demo provider reads facts from an optional `.insights.json`. The backend no longer keeps an empty answer for `/metrics/repositories`, so facts written a moment after start show at once.
- Updated dependencies [dd87cf7]
- Updated dependencies [dd87cf7]
- Updated dependencies [dd87cf7]
  - @gpachnanda/plugin-decision-records-common@0.1.0
  - @gpachnanda/plugin-decision-records-node@0.2.0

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
