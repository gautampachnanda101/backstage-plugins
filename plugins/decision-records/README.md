# @gpachnanda/plugin-decision-records

Frontend for decision records (ADRs and RFCs), for the new Backstage frontend system.

> **User guide:** how to install, set up and use this plugin is in the [user guide](https://gautampachnanda101.github.io/backstage-plugins/user-guide/install/), and the other plugins are listed [there](https://gautampachnanda101.github.io/backstage-plugins/user-guide/).

- **Decisions page** at `/decisions`, with sub-pages Explore, Dashboard, Attention, Health, Adoption, Engagement, Quality and Publish.
- **Record page** (entity tab) for ADR and RFC entities: facts, health with reasons, the document from git, activity, relations. "Decided on" comes from the record, else from git, and says which.
- With a publisher switched on, publishing to it: a panel on the record page, and the Publish sub-page for many records or whole org units.
- On an accepted decision, the repositories it was about and a before and after view of their pull request flow.
- Cards for entities that decisions can be about, and two home page widgets.
- Search results for ADRs and RFCs, with the status as text and a note when a diagram matched. Needs the [search module](https://github.com/gautampachnanda101/backstage-plugins/tree/main/plugins/search-backend-module-decision-records) to index them.
- Needs `@gpachnanda/plugin-decision-records-backend` and the catalog module. Reads the organisation tree through the backend; install `plugin-org-units` to edit it.

Uses only public Backstage APIs and never changes other plugins (ADR023). Every visual has a text form, and tests run an accessibility check (ADR017).

## Install

```sh
yarn --cwd packages/app add @gpachnanda/plugin-decision-records
```

Then follow [Install and try it](https://github.com/gautampachnanda101/backstage-plugins/blob/main/docs/user-guide/install.md) to switch it on.

## More

- [User guide](https://github.com/gautampachnanda101/backstage-plugins/tree/main/docs/user-guide)
- [Moving from plugin-adr](https://github.com/gautampachnanda101/backstage-plugins/blob/main/docs/migration-from-plugin-adr.md)
- [Reporting a vulnerability](https://github.com/gautampachnanda101/backstage-plugins/blob/main/SECURITY.md)
