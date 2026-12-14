---
'@gpachnanda/plugin-decision-records-backend': patch
---

Refuses `constructor`, `__proto__` and the other names that every object has as an organisation unit. They used to be read as units and answered with an empty list instead of "not found".
