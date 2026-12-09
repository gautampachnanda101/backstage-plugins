# @gpachnanda/plugin-decision-records

Frontend for decision records (ADRs and RFCs), for the new Backstage frontend system.

- **Decisions page** at `/decisions`, with sub-pages Explore, Dashboard, Health, Adoption, Engagement, Quality and Repository insights.
- **Record page** (entity tab) for ADR and RFC entities: facts, health with reasons, the document from git, activity, relations. "Decided on" comes from the record, else from git, and says which.
- Cards for entities that decisions can be about, and two home page widgets.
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
