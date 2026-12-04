# @backstage-community/plugin-decision-records

Frontend for decision records (ADRs and RFCs), for the new Backstage frontend system.

- **Decisions page** at `/decisions`, with sub-pages Explore, Dashboard, Health and Adoption.
- **Record page** (entity tab) for ADR and RFC entities: facts, health with reasons, the document from git, activity, relations. "Decided on" comes from the record, else from git, and says which.
- Cards for entities that decisions can be about, and two home page widgets.
- Needs `@backstage-community/plugin-decision-records-backend` and the catalog module. Reads the organisation tree through the backend; install `plugin-org-units` to edit it.

Uses only public Backstage APIs and never changes other plugins (ADR023). Every visual has a text form, and tests run an accessibility check (ADR017).
