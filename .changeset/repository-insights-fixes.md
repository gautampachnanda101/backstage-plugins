---
'@gpachnanda/plugin-catalog-backend-module-decision-records': patch
'@gpachnanda/plugin-decision-records-backend': patch
---

Repository insights now reach the catalog: each `repository-insights` Resource carries the location annotations the catalog requires, and the module logs how many repositories it wrote. A component whose source location is not a supported repository (for example the demo's `local://`) falls back to its `github.com/project-slug`. The local demo provider reads facts from an optional `.insights.json`. The backend no longer keeps an empty answer for `/metrics/repositories`, so facts written a moment after start show at once.
