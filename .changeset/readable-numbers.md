---
'@gpachnanda/plugin-decision-records': patch
'@gpachnanda/plugin-decision-records-backend': patch
---

Fix the template completeness on the Quality page, which showed 60% as 6000%. Waits read as days or years ("5.8 years of 14 days") instead of thousands of hours, in the table and in the action text. The Dashboard says the first read may still be running when there are no records yet.
