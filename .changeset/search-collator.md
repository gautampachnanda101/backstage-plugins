---
'@gpachnanda/plugin-search-backend-module-decision-records': minor
'@gpachnanda/plugin-decision-records-backend': minor
---

New search module: ADRs and RFCs, including the text inside their diagrams, are indexed for Backstage search every 30 minutes (`decisionRecords.search.schedule`). The backend gains `GET /records/metadata`, which answers the health score of up to 100 records in one call, and the parsed text of the ones listed in `text`.
