# @gautampachnanda101/plugin-org-units-backend

Backend for the organisation tree: a REST API at `/api/org-units`, its own database, and the `orgUnits.manage` permission.

```ts
backend.add(import('@gautampachnanda101/plugin-org-units-backend'));
```

```yaml
orgUnits:
  units:
    - { id: acme, name: Acme, type: org }
    - { id: payments, name: Payments, type: team, parent: acme }
```

Units in app-config win over units created in the UI. Other plugins read the tree with a service token at `/internal/units`.

## More

- [User guide](https://github.com/gautampachnanda101/backstage-plugins/tree/main/docs/user-guide)
- [Moving from plugin-adr](https://github.com/gautampachnanda101/backstage-plugins/blob/main/docs/migration-from-plugin-adr.md)
- [Reporting a vulnerability](https://github.com/gautampachnanda101/backstage-plugins/blob/main/SECURITY.md)
