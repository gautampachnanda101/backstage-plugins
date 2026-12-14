---
'@gpachnanda/plugin-decision-records-backend': patch
---

Reads a record's text only from the file the catalog says manages it. Before, the backend read whatever location the `decisions.backstage.io/source-location` annotation named, with the organisation's credentials, so an entity from another source could point it at a file it does not own. A record whose two location annotations disagree now answers "not found".
