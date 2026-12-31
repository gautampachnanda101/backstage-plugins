# @gpachnanda/plugin-topologue

## 0.2.0

### Minor Changes

- b24c3d0: Topologue now works with Tech Insights, search and the organisation page, each only when that plugin is installed.
  `@gpachnanda/plugin-topologue-backend/tech-insights` records facts about each architecture export and ships two checks,
  `@gpachnanda/plugin-topologue-backend/search` indexes workspaces and their elements and opens the Architecture tab
  with the element picked, and the organisation page lists the workspaces that a unit owns. The packages they extend are
  optional peer dependencies. See `docs/user-guide/topologue-integrations.md`.

  `OrgUnitsApi` in `@gpachnanda/plugin-org-units` gains `hasArchitecture()` and `architecture()`. An application that
  implements the interface itself must add them; the packaged client does.

### Patch Changes

- a0ced1b: scale the picture on the Architecture card to the width of the card. A wide picture was cut off at the right, because the card kept the fixed size the export gave it.
- Updated dependencies [b24c3d0]
  - @gpachnanda/plugin-topologue-common@0.2.0

## 0.1.0

### Minor Changes

- 7f1e625: draw the System and the Domain of the catalog with Topologue: a Catalog diagram tab with the picture, the words and the .topo text. The picture needs the optional package @gpachnanda/topologue; without it the tab gives the text and says why.
- 7f1e625: link the Architecture tab to the Cryptography tab of the same entity when the cbom plugin has read a bill of materials for it.
- 7f1e625: add the Architecture entry to the menu, with a page that lists every entity that names a workspace, and a card with the first picture on the overview of such an entity.
- 7f1e625: add the topologue frontend: an Architecture tab that shows the pictures Topologue exported, as a picture or as text, says whether they are out of date, and lets you pick an element by pointer or keyboard.

### Patch Changes

- Updated dependencies [7f1e625]
- Updated dependencies [7f1e625]
  - @gpachnanda/plugin-topologue-common@0.1.0
