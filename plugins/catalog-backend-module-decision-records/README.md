# @gpachnanda/plugin-catalog-backend-module-decision-records

Catalog module for the decision-records plugins. It discovers repositories, scans them incrementally
for ADR and RFC markdown files, and emits `ADR` / `RFC` catalog entities with relations and org
`Group` entities. See `docs/spec/03-catalog-module.md` and ADR020.

> **User guide:** how to install, set up and use this plugin is in the [user guide](https://gautampachnanda101.github.io/backstage-plugins/user-guide/install/), and the other plugins are listed [there](https://gautampachnanda101.github.io/backstage-plugins/user-guide/).

## Install

```sh
yarn --cwd packages/backend add @gpachnanda/plugin-catalog-backend-module-decision-records
```

Then follow [Install and try it](https://github.com/gautampachnanda101/backstage-plugins/blob/main/docs/user-guide/install.md) to switch it on.

## More

- [User guide](https://github.com/gautampachnanda101/backstage-plugins/tree/main/docs/user-guide)
- [Moving from plugin-adr](https://github.com/gautampachnanda101/backstage-plugins/blob/main/docs/migration-from-plugin-adr.md)
- [Reporting a vulnerability](https://github.com/gautampachnanda101/backstage-plugins/blob/main/SECURITY.md)
