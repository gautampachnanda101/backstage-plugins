# @backstage-community/plugin-org-units-backend

Backend for the organisation tree: a REST API at `/api/org-units`, its own database, and the `orgUnits.manage` permission.

```ts
backend.add(import('@backstage-community/plugin-org-units-backend'));
```

```yaml
orgUnits:
  units:
    - { id: acme, name: Acme, type: org }
    - { id: payments, name: Payments, type: team, parent: acme }
```

Units in app-config win over units created in the UI. Other plugins read the tree with a service token at `/internal/units`.
