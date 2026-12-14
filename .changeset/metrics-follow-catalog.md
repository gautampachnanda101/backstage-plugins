---
'@gpachnanda/plugin-decision-records-backend': minor
---

The metrics lists now show a person only the records and components that the Backstage catalog shows to them. Before, every list was built with the service's own credentials, so anyone who held the metrics permission saw the titles, owners and findings of records they could not open. The page of a single record answers "not found" for one they cannot see. The totals per organisation are still aggregates and can count records a person cannot see. If the catalog check fails, the request fails.
