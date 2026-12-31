---
'@gpachnanda/plugin-decision-records-common': minor
'@gpachnanda/plugin-decision-records-node': minor
'@gpachnanda/plugin-catalog-backend-module-decision-records': minor
---

read a record's status with the lifecycle of its template. A record in the Gareth Morgan layout that says `ACTIVE`, or an EdgeX one that says `approved`, is now read as accepted. Before, the status of such a record was read with the default ADR statuses and came out as `proposed`. The template that the text turns out to be chooses the lifecycle, in a central repository and in a component repository alike. To use other statuses with a template, name them in `decisionRecords.defaults.templateLifecycles` (a template id to a lifecycle id); a folder's or an org unit's own lifecycle still wins.
