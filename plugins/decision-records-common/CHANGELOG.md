# @gpachnanda/plugin-decision-records-common

## 0.4.2

### Patch Changes

- f48e1a8: Plainer wording in the readmes, and a fix for a line in the `cbom-common` readme that said the backend and screens were still to come.

## 0.4.1

### Patch Changes

- 333203b: Point each package's page on npm at the user guide: a link at the top of the readme.

## 0.4.0

### Minor Changes

- b24c3d0: add five ADR templates, so every template of the architecture-decision-record repository is read: EdgeX Foundry, Gareth Morgan, GIG Cymru NHS Wales, Important Technical Decisions (`itd`) and arc42. Each is found from its headings, so records in these layouts get a template and a completeness figure. An example of each is in `examples/decision-formats`.
- b24c3d0: read a record's status with the lifecycle of its template. A record in the Gareth Morgan layout that says `ACTIVE`, or an EdgeX one that says `approved`, is now read as accepted. Before, the status of such a record was read with the default ADR statuses and came out as `proposed`. The template that the text turns out to be chooses the lifecycle, in a central repository and in a component repository alike. To use other statuses with a template, name them in `decisionRecords.defaults.templateLifecycles` (a template id to a lifecycle id); a folder's or an org unit's own lifecycle still wins.

## 0.3.1

### Patch Changes

- 5a30ae4: read a section name that has a number or an emoji in front (`## 1. Context`, `## 📝 Decision`), and read `Use cases`, `Use cases / motivation` and `Proposed solution` as sections of the proposal template.
- 56cc99d: warn with `KIND_MISMATCH` when a record matches no template of its kind but has the layout of a template of the other kind, such as an RFC-shaped record in an ADR folder.

## 0.3.0

### Minor Changes

- af12668: A record can name the cryptographic algorithms it chose with `crypto` front matter, and a proposed record can set it.
- b88f634: Publishing now attaches the images a record keeps in its repository (PNG, JPEG, GIF, WebP and SVG, including
  draw.io and Excalidraw exports), and draws other diagrams with any renderer a module registers. Fences such as
  `puml` and `dot`, and `@startuml` blocks, are matched to their diagrams.

  Each org unit can have its own Confluence space and parent page
  (`decisionRecords.publishers.confluence.orgs`), inherited by the units below it, and a publish request can name the
  parent page.

  A diagram type can instead be handed to an installed Confluence app
  (`decisionRecords.publishers.confluence.diagramMacros`).

- f09b353: Publish records through publisher modules: new publishing endpoints and scheduled publishing. Entities now record their repository's visibility; unknown counts as private.

## 0.2.1

### Patch Changes

- 5b6560b: Fixes found by running the demo image. The organisation and sort selects of the Engagement page now sit in one aligned row. Fenced code blocks in a record are boxed and can be scrolled with the keyboard. Template files such as `adr-template.md` and `adr000-template.md` are no longer read as decisions. The default template no longer overrides detection, so a record laid out differently from the Rust or MADR template is no longer scored against it and shown at 0% complete. Two RFC templates were added so that real layouts are recognised: `rfc-rust-legacy` for the Rust layout before 2018 and `rfc-proposal` for free-form proposals such as Kotlin KEEPs.

## 0.2.0

### Minor Changes

- d20f0c5: A record page now shows **Before and after** for an accepted decision: for each repository behind it, the pull requests merged a week and the median hours to merge, in the complete weeks before and after the decision date, with a caution that this shows change and not cause. Repository facts gain a weekly series of merged pull requests (`pullRequests.weekly`). `decisionRecords.metrics.pages.beforeAfter` replaces the caution. The weekly series is not offered to Tech Insights as a fact.

## 0.1.0

### Minor Changes

- dd87cf7: Engagement endpoints: `GET /metrics/engagement` (one row per record: pull requests, comments, who reviewed and commented, hours to first review), `GET /records/:kind/:namespace/:name/engagement`, and `GET /metrics/contributors`, all paginated (limit 1 to 100) and filterable by organisation unit. `GET /about` now reports `showLogins`. People appear by their catalog display name, or by login only when `decisionRecords.privacy.showLogins` is on; otherwise as "Unmapped person" with a short hash. To make this possible the catalog module now writes the reviewers and commenters of each pull request onto the record's `spec.activity.prs` (hashes and counts, at most 20 each).

  Review SLAs and template compliance: `GET /metrics/sla` lists the open decision pull requests with how long each has waited against its limit (ok, at risk, breached), with a call to action; `GET /metrics/compliance` lists the records that do not follow their template, naming the missing sections, with an action for each. Limits and thresholds are configured under `decisionRecords.metrics.reviewSla`, `.compliance` and `.actions`.

  Links between records: `GET /metrics/links` gives, per record, the links in and out by relation (supersedes, implements, relates to, decides for), the length of its supersede chain, and flags for records with no links, accepted RFCs that no ADR carries out, and broken links, each with an action. `GET /records/:kind/:namespace/:name/links` returns the records and things within two links.

  Impact index: `GET /metrics/impact` ranks every ADR and RFC by an explained score from 0 to 100, built from seven factors that each show their points: reach, adoption, implementation, durability, engagement, timeliness and review before merge. The weights (which must add up to 100) and the caps are configured under `decisionRecords.metrics.impact`. Each record also gets a percentile and a band among records of its kind. It is an indicator to read with the record, not a verdict.

- dd87cf7: Add the `RepositoryInsights` types and `isRepositoryInsightsEntity` for the facts of one repository (pull request flow, CI, branches, ownership, hotspots), which the catalog module will write onto a `repository-insights` Resource entity (ADR027).

## 0.0.2

### Patch Changes

- Add search keywords and an Install section with the exact command to each package, so the npm page says how to use it.

## 0.0.1

### Patch Changes

- 49cf7fb: First release (0.0.1). ADRs and RFCs as catalog entities read from local git checkouts, the Decisions page with Explore, Dashboard, Health and Adoption, the record page, Tech Insights checks, and the organisation tree as its own plugin family. The Health tab shows the source control API usage (calls, failures, retries, rate limit left). A GitHub provider that reads repositories, commits, pull requests and reviews through the credentials Backstage already holds (a GitHub App for organisations, a read-only token for personal accounts). Pull requests can be opened by a dedicated GitHub App whose private key stays in HashiCorp Vault (Transit signing), or with the requesting user's own token. The catalog module's default export installs both the catalog module and the authoring module, and a restart scans again after a short delay. GitLab, Bitbucket and Azure DevOps providers, the propose-a-decision screen and Confluence publishing are not part of this release.
