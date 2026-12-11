---
'@gpachnanda/plugin-decision-records': minor
'@gpachnanda/plugin-decision-records-backend': minor
---

Choose how a table starts. `decisionRecords.tables.<table>` sets the column a table is sorted by (`defaultSort`) and the columns it leaves out (`hide`), for every sortable table on the Decisions pages. The backend checks the setting at startup and serves it in `/about`.
