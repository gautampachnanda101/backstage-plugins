# @gpachnanda/plugin-topologue

## 0.3.1

### Patch Changes

- 333203b: Point each package's page on npm at the user guide: a link at the top of the readme.
- Updated dependencies [333203b]
  - @gpachnanda/plugin-topologue-common@0.3.1

## 0.3.0

### Minor Changes

- ea5230d: Fix links that led to a missing page, and say which boxes of a picture have one.

  - The Architecture page, search and Tech Insights list only components, systems and domains, the kinds that have an Architecture tab. A Resource that named a workspace used to be listed, and its link ended in "404 Page not found". `ARCHITECTURE_KINDS` is exported from the common package.
  - Each box says in words, and by an underline, whether the catalog has an entity for it ("In the catalog" or "Diagram only"), and the text form says the same. One read of the catalog marks the whole picture.
  - A box with no entity is explained as appearing only in the diagram, with the annotations that would link it, instead of "No catalog entity carries this path". The panel is announced to screen readers and sits above the picture.
  - The overview card link reads "Open the Architecture tab (n pictures)".
  - `TopologueApi.entityForPath` is replaced by `entitiesByPath`, which returns every element path of a workspace with its entity. Code that implements `TopologueApi` must change.

### Patch Changes

- Updated dependencies [ea5230d]
  - @gpachnanda/plugin-topologue-common@0.3.0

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
