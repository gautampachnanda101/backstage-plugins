# @gpachnanda/plugin-decision-records-node

## 0.4.2

### Patch Changes

- f48e1a8: Plainer wording in the readmes, and a fix for a line in the `cbom-common` readme that said the backend and screens were still to come.
- Updated dependencies [f48e1a8]
  - @gpachnanda/plugin-decision-records-common@0.4.2

## 0.4.1

### Patch Changes

- 333203b: Point each package's page on npm at the user guide: a link at the top of the readme.
- Updated dependencies [333203b]
  - @gpachnanda/plugin-decision-records-common@0.4.1

## 0.4.0

### Minor Changes

- b24c3d0: read a record's status with the lifecycle of its template. A record in the Gareth Morgan layout that says `ACTIVE`, or an EdgeX one that says `approved`, is now read as accepted. Before, the status of such a record was read with the default ADR statuses and came out as `proposed`. The template that the text turns out to be chooses the lifecycle, in a central repository and in a component repository alike. To use other statuses with a template, name them in `decisionRecords.defaults.templateLifecycles` (a template id to a lifecycle id); a folder's or an org unit's own lifecycle still wins.

### Patch Changes

- Updated dependencies [b24c3d0]
- Updated dependencies [b24c3d0]
  - @gpachnanda/plugin-decision-records-common@0.4.0

## 0.3.0

### Minor Changes

- bcb0e93: Add the Confluence publisher module (Confluence Cloud, API token). The node package gains `publishContentHash` and a `warnings` list on `PublishResult`.
- 6315f47: Confluence pages are filed by the unit that owns the record, down to the team. A shared repository no longer makes a
  folder of its own, and its titles name the unit and pad the number, for example `PAYMENTS-ADR-0001`. Pages are kept in
  number order. Publishing again moves and renames pages published before; folder pages left empty are not deleted.
- 571be75: A failing record or diagram no longer stops the others, at ingestion or publishing, and the log names the file and
  a short cause without repeating its content. A diagram image Confluence rejects is shown as its source.
- 6186f2b: canOpenPullRequests takes the repository and the user's token, and says why not.
- 0e8a835: a provider can say it cannot open pull requests.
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

### Patch Changes

- f09b353: Publish records through publisher modules: new publishing endpoints and scheduled publishing. Entities now record their repository's visibility; unknown counts as private.
- Updated dependencies [af12668]
- Updated dependencies [b88f634]
- Updated dependencies [f09b353]
  - @gpachnanda/plugin-decision-records-common@0.3.0

## 0.2.1

### Patch Changes

- Updated dependencies [d20f0c5]
  - @gpachnanda/plugin-decision-records-common@0.2.0

## 0.2.0

### Minor Changes

- dd87cf7: The catalog module reads each repository that a Component points to and writes its facts (pull request flow, builds, branches, ownership by hash, the files that change most) on a `repository-insights` Resource. It reads an unchanged repository again only after 24 hours, never more than 200 repositories per run, and keeps the previous facts when one fails. Settings are under `techInsights.repositoryInsights`; `enabled: false` turns it off. An optional `quality` reader adds coverage and the quality gate from SonarQube or Codecov when a URL and a token are set. `ScmProvider` gains the optional `getInsightsFingerprint` and `getRepositorySnapshot`.

### Patch Changes

- Updated dependencies [dd87cf7]
- Updated dependencies [dd87cf7]
  - @gpachnanda/plugin-decision-records-common@0.1.0

## 0.1.0

### Minor Changes

- 240ec41: Collect who comments on decision pull requests, for the engagement views: each pull request now lists its `commenters` (review and conversation comments per person), read from the review thread request with no extra request per comment. The new setting `decisionRecords.privacy.showLogins` (default `false`) also keeps the clear GitHub login next to each hash, so the views can name people.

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
