---
'@gpachnanda/plugin-decision-records-node': minor
'@gpachnanda/plugin-catalog-backend-module-decision-records': minor
---

Collect who comments on decision pull requests, for the engagement views: each pull request now lists its `commenters` (review and conversation comments per person), read from the review thread request with no extra request per comment. The new setting `decisionRecords.privacy.showLogins` (default `false`) also keeps the clear GitHub login next to each hash, so the views can name people.
