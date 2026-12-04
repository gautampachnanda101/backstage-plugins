# @backstage-community/plugin-decision-records-backend

Backend for decision records: health, dashboard and adoption metrics, record bodies read from git, templates, lifecycles, finding texts, repository mapping rules and the authoring API (`POST /records/pr`).

```ts
backend.add(import('@backstage-community/plugin-decision-records-backend'));
```

Configuration is under `decisionRecords` (health weights in `metrics.weights`, rules, findings, authoring). The organisation tree is read from the org-units plugin when it is installed, and is empty otherwise (ADR024). `GET /about` says whether figures come from demo data.
