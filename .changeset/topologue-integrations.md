---
'@gpachnanda/plugin-topologue-backend': minor
'@gpachnanda/plugin-topologue-common': minor
'@gpachnanda/plugin-topologue': minor
'@gpachnanda/plugin-org-units': minor
---

Topologue now works with Tech Insights, search and the organisation page, each only when that plugin is installed.
`@gpachnanda/plugin-topologue-backend/tech-insights` records facts about each architecture export and ships two checks,
`@gpachnanda/plugin-topologue-backend/search` indexes workspaces and their elements and opens the Architecture tab
with the element picked, and the organisation page lists the workspaces that a unit owns. The packages they extend are
optional peer dependencies. See `docs/user-guide/topologue-integrations.md`.

`OrgUnitsApi` in `@gpachnanda/plugin-org-units` gains `hasArchitecture()` and `architecture()`. An application that
implements the interface itself must add them; the packaged client does.
