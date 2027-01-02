# @gpachnanda/plugin-decision-records-backend

## 0.9.0

### Minor Changes

- 6aea29b: A superseded record's published page now gets the "This decision is superseded" banner, added by the publisher's scheduled run.

## 0.8.0

### Minor Changes

- c90ca8f: `POST /publish/:target` also takes `records`, a list of up to 100 ADR or RFC refs, to publish only those.

## 0.7.4

### Patch Changes

- f48e1a8: Plainer wording in the readmes, and a fix for a line in the `cbom-common` readme that said the backend and screens were still to come.
- Updated dependencies [f48e1a8]
  - @gpachnanda/plugin-decision-records-common@0.4.2
  - @gpachnanda/plugin-decision-records-node@0.4.2

## 0.7.3

### Patch Changes

- 333203b: Point each package's page on npm at the user guide: a link at the top of the readme.
- Updated dependencies [333203b]
  - @gpachnanda/plugin-decision-records-common@0.4.1
  - @gpachnanda/plugin-decision-records-node@0.4.1

## 0.7.2

### Patch Changes

- Updated dependencies [b24c3d0]
- Updated dependencies [b24c3d0]
  - @gpachnanda/plugin-decision-records-common@0.4.0
  - @gpachnanda/plugin-decision-records-node@0.4.0

## 0.7.1

### Patch Changes

- a9fa280: build against Backstage 1.58.0. The three backend packages now depend on `@backstage/plugin-catalog-node` 4, which Backstage 1.58 uses, so install them in an app on Backstage 1.58.
- Updated dependencies [5a30ae4]
- Updated dependencies [56cc99d]
  - @gpachnanda/plugin-decision-records-common@0.3.1

## 0.7.0

### Minor Changes

- 5bb702a: Records of private repositories can be published to Confluence when the owner sets
  `publishers.confluence.privateRepos.publish` (default off). Pages are restricted to the configured groups, or left
  to the space's permissions with `access: space`. An org unit's `allowPrivate` can now only turn it off.
- 6315f47: Confluence pages are filed by the unit that owns the record, down to the team. A shared repository no longer makes a
  folder of its own, and its titles name the unit and pad the number, for example `PAYMENTS-ADR-0001`. Pages are kept in
  number order. Publishing again moves and renames pages published before; folder pages left empty are not deleted.
- af12668: A record can name the cryptographic algorithms it chose with `crypto` front matter, and a proposed record can set it.
- 6186f2b: the user's own GitHub token, from the X-GitHub-Token header, opens the pull request and decides the capability; an App is optional.
- 0e8a835: add GET /authoring/capability, which says whether the user can propose a decision.
- 91ab738: The link back to Backstage on a published page can be set with
  `decisionRecords.publishers.confluence.backstageUrl` (default `app.baseUrl`), a new address updates published pages,
  and a link only this machine can open is warned about.
  `PublishableRecord` now carries `backstageUrl`.

  The folder pages the publisher creates now list the pages beneath them.

- b88f634: Publishing now attaches the images a record keeps in its repository (PNG, JPEG, GIF, WebP and SVG, including
  draw.io and Excalidraw exports), and draws other diagrams with any renderer a module registers. Fences such as
  `puml` and `dot`, and `@startuml` blocks, are matched to their diagrams.

  Each org unit can have its own Confluence space and parent page
  (`decisionRecords.publishers.confluence.orgs`), inherited by the units below it, and a publish request can name the
  parent page.

  A diagram type can instead be handed to an installed Confluence app
  (`decisionRecords.publishers.confluence.diagramMacros`).

- f09b353: Publish records through publisher modules: new publishing endpoints and scheduled publishing. Entities now record their repository's visibility; unknown counts as private.
- ecb29d1: Publish to several Confluence instances, each serving the org units it lists. Add `decisionRecords.publishers.<id>` with `type: confluence` and `units`. An existing single-instance configuration needs no change.

### Patch Changes

- 571be75: A failing record or diagram no longer stops the others, at ingestion or publishing, and the log names the file and
  a short cause without repeating its content. A diagram image Confluence rejects is shown as its source.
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

## 0.6.0

### Minor Changes

- 94ab9d9: The metrics lists now show a person only the records and components that the Backstage catalog shows to them. Before, every list was built with the service's own credentials, so anyone who held the metrics permission saw the titles, owners and findings of records they could not open. The page of a single record answers "not found" for one they cannot see. The totals per organisation are still aggregates and can count records a person cannot see. If the catalog check fails, the request fails.

## 0.5.2

### Patch Changes

- 6a19669: Refuses a proposal whose title, owner or links contain a line break or other control character, or whose tags or links contain a comma or a square bracket. Before, such a value could add a front matter key or a forged co-author line to the pull request.
- 3d25e24: Reads a record's text only from the file the catalog says manages it. Before, the backend read whatever location the `decisions.backstage.io/source-location` annotation named, with the organisation's credentials, so an entity from another source could point it at a file it does not own. A record whose two location annotations disagree now answers "not found".
- 6a19669: Refuses `constructor`, `__proto__` and the other names that every object has as an organisation unit. They used to be read as units and answered with an empty list instead of "not found".

## 0.5.1

### Patch Changes

- c7d98cd: Stops the "Fix these first" lists from saying "Nothing needs attention" before the first scan has found any records. The endpoint now reports how many items it looked at, and a list with none says that none were found yet and that the first scan can take a few minutes.

## 0.5.0

### Minor Changes

- 90a3e43: Adds "Fix these first": the ten ADRs, RFCs, components and services that most need attention, on the Dashboard and on a new Attention tab. Choose how they are ranked: by failing checks (the default), by a weighted score, or by fixed rules. Every row says which checks it fails. The thresholds, weights, rule order, wording and default ranking are all configuration under `decisionRecords.metrics.attention`. A component with no repository data is counted as not ranked, never as a failure. The endpoint is `GET /metrics/attention`.

### Patch Changes

- 58bac43: Fixes the "Fix these first" lists. A record outside the default namespace now links to its own page, an organisation that does not exist returns not found instead of an empty list, and an empty rank uses the configured one.
- Updated dependencies [5b6560b]
  - @gpachnanda/plugin-decision-records-common@0.2.1

## 0.4.0

### Minor Changes

- 7f817bc: Search can save a search: its term, result types and filters, under a name, privately or shared with everyone. The search page lists the saved searches, runs one on a click, and lets the owner delete it. The backend gains `GET`, `POST` and `DELETE /saved-searches` and a `saved_searches` table, at most 100 per reader.
- 6c0d3cf: New search module: ADRs and RFCs, including the text inside their diagrams, are indexed for Backstage search every 30 minutes (`decisionRecords.search.schedule`). The backend gains `GET /records/metadata`, which answers the health score of up to 100 records in one call, and the parsed text of the ones listed in `text`.

## 0.3.0

### Minor Changes

- d20f0c5: A record page now shows **Before and after** for an accepted decision: for each repository behind it, the pull requests merged a week and the median hours to merge, in the complete weeks before and after the decision date, with a caution that this shows change and not cause. Repository facts gain a weekly series of merged pull requests (`pullRequests.weekly`). `decisionRecords.metrics.pages.beforeAfter` replaces the caution. The weekly series is not offered to Tech Insights as a fact.

### Patch Changes

- Updated dependencies [d20f0c5]
  - @gpachnanda/plugin-decision-records-common@0.2.0
  - @gpachnanda/plugin-decision-records-node@0.2.1

## 0.2.0

### Minor Changes

- 5b286b3: Choose how a table starts. `decisionRecords.tables.<table>` sets the column a table is sorted by (`defaultSort`) and the columns it leaves out (`hide`), for every sortable table on the Decisions pages. The backend checks the setting at startup and serves it in `/about`.

## 0.1.1

### Patch Changes

- d1c3e32: Fix the template completeness on the Quality page, which showed 60% as 6000%. Waits read as days or years ("5.8 years of 14 days") instead of thousands of hours, in the table and in the action text. The Dashboard says the first read may still be running when there are no records yet.

  The charts use colour: a six-hue palette for bars, lines, gauge, stacked bars and heatmap, each at least 3:1 against both white and black. Patterns, markers, dashes and text still carry the meaning, so nothing depends on colour alone.

  Charts are drawn at their natural size with rounded marks, thin pale patterns and no black outlines. Stacked bars write each segment's value and share above it and its name below it.

## 0.1.0

### Minor Changes

- dd87cf7: Engagement endpoints: `GET /metrics/engagement` (one row per record: pull requests, comments, who reviewed and commented, hours to first review), `GET /records/:kind/:namespace/:name/engagement`, and `GET /metrics/contributors`, all paginated (limit 1 to 100) and filterable by organisation unit. `GET /about` now reports `showLogins`. People appear by their catalog display name, or by login only when `decisionRecords.privacy.showLogins` is on; otherwise as "Unmapped person" with a short hash. To make this possible the catalog module now writes the reviewers and commenters of each pull request onto the record's `spec.activity.prs` (hashes and counts, at most 20 each).

  Review SLAs and template compliance: `GET /metrics/sla` lists the open decision pull requests with how long each has waited against its limit (ok, at risk, breached), with a call to action; `GET /metrics/compliance` lists the records that do not follow their template, naming the missing sections, with an action for each. Limits and thresholds are configured under `decisionRecords.metrics.reviewSla`, `.compliance` and `.actions`.

  Links between records: `GET /metrics/links` gives, per record, the links in and out by relation (supersedes, implements, relates to, decides for), the length of its supersede chain, and flags for records with no links, accepted RFCs that no ADR carries out, and broken links, each with an action. `GET /records/:kind/:namespace/:name/links` returns the records and things within two links.

  Impact index: `GET /metrics/impact` ranks every ADR and RFC by an explained score from 0 to 100, built from seven factors that each show their points: reach, adoption, implementation, durability, engagement, timeliness and review before merge. The weights (which must add up to 100) and the caps are configured under `decisionRecords.metrics.impact`. Each record also gets a percentile and a band among records of its kind. It is an indicator to read with the record, not a verdict.

- dd87cf7: Add `GET /metrics/repositories` (paginated, 1 to 100 per page, sorted by name) and `GET /metrics/repositories/:name`, which return the facts of each repository from the `repository-insights` entities in the catalog. They carry numbers and paths only, and need the metrics read permission.
- dd87cf7: `decisionRecords.privacy.showLogins` now defaults to `true`, so the engagement views name people by their GitHub login instead of "Unmapped person". Set it to `false` to keep only hashes. Activity stored while it was off stays unnamed until the next full scan.

### Patch Changes

- dd87cf7: Repository insights now reach the catalog: each `repository-insights` Resource carries the location annotations the catalog requires, and the module logs how many repositories it wrote. A component whose source location is not a supported repository (for example the demo's `local://`) falls back to its `github.com/project-slug`. The local demo provider reads facts from an optional `.insights.json`. The backend no longer keeps an empty answer for `/metrics/repositories`, so facts written a moment after start show at once.
- Updated dependencies [dd87cf7]
- Updated dependencies [dd87cf7]
- Updated dependencies [dd87cf7]
  - @gpachnanda/plugin-decision-records-common@0.1.0
  - @gpachnanda/plugin-decision-records-node@0.2.0

## 0.0.3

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
