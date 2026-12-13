---
'@gpachnanda/plugin-search-backend-module-decision-records': minor
---

A new app no longer has empty search for a whole period. The first run after start-up is repeated, up to 10 times and 30 seconds apart, until it finds records (`decisionRecords.search.retryWhenEmpty.attempts` and `intervalSeconds`; 0 attempts turns it off). The default schedule is now every 10 minutes, like Backstage's catalog collator, instead of every 30.
