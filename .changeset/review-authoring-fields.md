---
'@gpachnanda/plugin-decision-records-backend': patch
---

Refuses a proposal whose title, owner or links contain a line break or other control character, or whose tags or links contain a comma or a square bracket. Before, such a value could add a front matter key or a forged co-author line to the pull request.
