# @gpachnanda/plugin-topologue-common

## 0.2.0

### Minor Changes

- b24c3d0: Topologue now works with Tech Insights, search and the organisation page, each only when that plugin is installed.
  `@gpachnanda/plugin-topologue-backend/tech-insights` records facts about each architecture export and ships two checks,
  `@gpachnanda/plugin-topologue-backend/search` indexes workspaces and their elements and opens the Architecture tab
  with the element picked, and the organisation page lists the workspaces that a unit owns. The packages they extend are
  optional peer dependencies. See `docs/user-guide/topologue-integrations.md`.

  `OrgUnitsApi` in `@gpachnanda/plugin-org-units` gains `hasArchitecture()` and `architecture()`. An application that
  implements the interface itself must add them; the packaged client does.

## 0.1.0

### Minor Changes

- 7f1e625: draw the System and the Domain of the catalog with Topologue: a Catalog diagram tab with the picture, the words and the .topo text. The picture needs the optional package @gpachnanda/topologue; without it the tab gives the text and says why.
- 7f1e625: add the topologue common package: read the manifest `topo export` writes, make its pictures safe to show, describe them in words and tell whether an export is out of date.
