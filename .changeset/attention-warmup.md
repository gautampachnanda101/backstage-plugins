---
'@gpachnanda/plugin-decision-records-backend': patch
'@gpachnanda/plugin-decision-records': patch
---

Stops the "Fix these first" lists from saying "Nothing needs attention" before the first scan has found any records. The endpoint now reports how many items it looked at, and a list with none says that none were found yet and that the first scan can take a few minutes.
