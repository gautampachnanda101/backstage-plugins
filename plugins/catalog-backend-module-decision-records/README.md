# @backstage-community/plugin-catalog-backend-module-decision-records

Catalog module for the decision-records plugins. It discovers repositories, scans them incrementally
for ADR and RFC markdown files, and emits `ADR` / `RFC` catalog entities with relations and org
`Group` entities. See `docs/spec/03-catalog-module.md` and ADR020.
