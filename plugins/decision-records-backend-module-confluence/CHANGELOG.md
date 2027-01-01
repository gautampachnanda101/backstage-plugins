# @gpachnanda/plugin-decision-records-backend-module-confluence

## 0.1.2

### Patch Changes

- 333203b: Point each package's page on npm at the user guide: a link at the top of the readme.
- Updated dependencies [333203b]
  - @gpachnanda/plugin-decision-records-common@0.4.1
  - @gpachnanda/plugin-decision-records-node@0.4.1

## 0.1.1

### Patch Changes

- Updated dependencies [b24c3d0]
- Updated dependencies [b24c3d0]
  - @gpachnanda/plugin-decision-records-common@0.4.0
  - @gpachnanda/plugin-decision-records-node@0.4.0

## 0.1.0

### Minor Changes

- 2dde38a: Sign in to Confluence Cloud with a service account's OAuth 2.0 client credentials (`auth.cloud.oauth`), and set
  `auth.cloud.cloudId` to send calls through `api.atlassian.com`, which OAuth and scoped API tokens need.
- 5bb702a: Records of private repositories can be published to Confluence when the owner sets
  `publishers.confluence.privateRepos.publish` (default off). Pages are restricted to the configured groups, or left
  to the space's permissions with `access: space`. An org unit's `allowPrivate` can now only turn it off.
- bcb0e93: Add the Confluence publisher module (Confluence Cloud, API token). The node package gains `publishContentHash` and a `warnings` list on `PublishResult`.
- 6315f47: Confluence pages are filed by the unit that owns the record, down to the team. A shared repository no longer makes a
  folder of its own, and its titles name the unit and pad the number, for example `PAYMENTS-ADR-0001`. Pages are kept in
  number order. Publishing again moves and renames pages published before; folder pages left empty are not deleted.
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
