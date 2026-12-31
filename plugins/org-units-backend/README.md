# @gpachnanda/plugin-org-units-backend

Backend for the organisation tree: a REST API at `/api/org-units`, its own database, and the `orgUnits.manage` permission.

> **User guide:** how to install, set up and use this plugin is in the [user guide](https://gautampachnanda101.github.io/backstage-plugins/user-guide/#organisation-units), and the other plugins are listed [there](https://gautampachnanda101.github.io/backstage-plugins/user-guide/).

```ts
backend.add(import('@gpachnanda/plugin-org-units-backend'));
```

```yaml
orgUnits:
  units:
    - { id: acme, name: Acme, type: org }
    - { id: payments, name: Payments, type: team, parent: acme }
```

Units in app-config win over units created in the UI. Other plugins read the tree with a service token at `/internal/units`.

## Install

```sh
yarn --cwd packages/backend add @gpachnanda/plugin-org-units-backend
```

Then follow [Install and try it](https://github.com/gautampachnanda101/backstage-plugins/blob/main/docs/user-guide/install.md) to switch it on.

## More

- [User guide](https://github.com/gautampachnanda101/backstage-plugins/tree/main/docs/user-guide)
- [Moving from plugin-adr](https://github.com/gautampachnanda101/backstage-plugins/blob/main/docs/migration-from-plugin-adr.md)
- [Reporting a vulnerability](https://github.com/gautampachnanda101/backstage-plugins/blob/main/SECURITY.md)
