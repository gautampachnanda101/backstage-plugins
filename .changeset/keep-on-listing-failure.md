---
'@gpachnanda/plugin-catalog-backend-module-decision-records': patch
---

Keeps the records of a repository when the listing of its organisation fails. Before, one failed listing (a rate limit, an outage) made every repository of that organisation look deleted, and all their records left the catalog until the next scan. Now a failed listing changes nothing, and a repository is removed only when a complete listing no longer has it.
