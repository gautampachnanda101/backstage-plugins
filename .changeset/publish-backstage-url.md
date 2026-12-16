---
'@gpachnanda/plugin-decision-records-backend': minor
'@gpachnanda/plugin-decision-records-backend-module-confluence': minor
'@gpachnanda/plugin-decision-records-node': minor
---

The link back to Backstage on a published page can be set with
`decisionRecords.publishers.confluence.backstageUrl` (default `app.baseUrl`), a new address updates published pages,
and a link only this machine can open is warned about.
`PublishableRecord` now carries `backstageUrl`.

The folder pages the publisher creates now list the pages beneath them.
