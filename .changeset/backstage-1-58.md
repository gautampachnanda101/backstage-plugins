---
'@gpachnanda/plugin-catalog-backend-module-decision-records': patch
'@gpachnanda/plugin-cbom-backend': patch
'@gpachnanda/plugin-decision-records-backend': patch
'@gpachnanda/plugin-decision-records': patch
---

build against Backstage 1.58.0. The three backend packages now depend on `@backstage/plugin-catalog-node` 4, which Backstage 1.58 uses, so install them in an app on Backstage 1.58.
