# @gpachnanda/plugin-decision-records-backend

The backend for decision records. It works out the health, dashboard and adoption numbers and reads record bodies from git. It also serves templates, lifecycles, the wording of findings and the repository mapping rules, and it has the authoring API (`POST /records/pr`).

> **User guide:** how to install, set up and use this plugin is in the [user guide](https://gautampachnanda101.github.io/backstage-plugins/user-guide/install/), and the other plugins are listed [there](https://gautampachnanda101.github.io/backstage-plugins/user-guide/).

```ts
backend.add(import('@gpachnanda/plugin-decision-records-backend'));
```

Configuration is under `decisionRecords` (health weights in `metrics.weights`, rules, findings, authoring). The organisation tree is read from the org-units plugin when it is installed, and is empty otherwise (ADR024). `GET /about` says whether figures come from demo data.

## Install

```sh
yarn --cwd packages/backend add @gpachnanda/plugin-decision-records-backend
```

Then follow [Install and try it](https://github.com/gautampachnanda101/backstage-plugins/blob/main/docs/user-guide/install.md) to switch it on.

## More

- [User guide](https://github.com/gautampachnanda101/backstage-plugins/tree/main/docs/user-guide)
- [Moving from plugin-adr](https://github.com/gautampachnanda101/backstage-plugins/blob/main/docs/migration-from-plugin-adr.md)
- [Reporting a vulnerability](https://github.com/gautampachnanda101/backstage-plugins/blob/main/SECURITY.md)
