---
'@gpachnanda/plugin-decision-records': minor
'@gpachnanda/plugin-decision-records-backend': minor
---

Search can save a search: its term, result types and filters, under a name, privately or shared with everyone. The search page lists the saved searches, runs one on a click, and lets the owner delete it. The backend gains `GET`, `POST` and `DELETE /saved-searches` and a `saved_searches` table, at most 100 per reader.
