---
'@gpachnanda/plugin-decision-records-backend': minor
---

Add `GET /metrics/repositories` (paginated, 1 to 100 per page, sorted by name) and `GET /metrics/repositories/:name`, which return the facts of each repository from the `repository-insights` entities in the catalog. They carry numbers and paths only, and need the metrics read permission.
