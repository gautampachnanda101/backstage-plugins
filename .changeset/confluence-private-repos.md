---
'@gpachnanda/plugin-decision-records-backend': minor
'@gpachnanda/plugin-decision-records-backend-module-confluence': minor
---

Records of private repositories can be published to Confluence when the owner sets
`publishers.confluence.privateRepos.publish` (default off). Pages are restricted to the configured groups, or left
to the space's permissions with `access: space`. An org unit's `allowPrivate` can now only turn it off.
