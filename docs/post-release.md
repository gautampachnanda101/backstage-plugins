# After the release

Work that was left until the first release of the Topologue plugins is out. Each item says why it waits and what done looks like. Tick an item off here when it is done, and delete the page when the list is empty.

## Publish and prove

- [ ] **First npm publish of the three Topologue packages** (`plugin-topologue`, `-backend`, `-common`). The first publish of a new package is a manual step: `scripts/bootstrap-publish.sh`, then `scripts/trust-publishers.sh` so that later releases publish from CI. Done when all three are on npm and the version pull request opens.
- [ ] **Merge the version pull request** and let CI publish. Done when the release tags exist and the packages show the new versions.
- [ ] **Prove the published demo image.** Pull the new `decision-records-demo` image and check the ADR formats (`FORMAT_TEMPLATES` in `scripts/consumer/smoke.mjs`), the Architecture tab and card, the picture links to catalog entities, search for workspaces and elements, and a team's architecture on `/organisations`.
- [ ] **Consumer and image smoke for the Topologue integrations.** The consumer test cannot install packages that are not published. Once they are, add the `tech-insights` and `search` subpaths and the org-units architecture list to the smoke test.
- [ ] **Docker Hub description job** (`image-describe`) answers 403: the token has no scope to edit the repository description. Give it that scope, or drop the step.

## Accessibility

- [ ] **A `<main>` landmark for the org-units and decision-records pages.** Their `Page` is a plain `<div>`, so axe with all rules reports `landmark-one-main` and `region`. The cbom and topologue pages already use `<main>`. Add jest-axe tests and `/organisations` to `e2e/accessibility.spec.ts`, and add a changeset.

## Topologue

- [ ] **Rule results in the facts.** The Tech Insights facts say whether an export exists and is current, but not what `topo check` found, because the manifest does not carry rule results. Needs a manifest change in the `topo` repository first.
- [ ] **The organisation page link as a router link.** It is a plain link, so following it reloads the app. Use the app's router.
- [ ] **Improve the npm READMEs and the public sites** of both repositories now that the feature is complete.

## Housekeeping

- [ ] **Prettier sweep** as its own pull request: format the files that are not yet formatted, and nothing else.
- [ ] **Multi-instance Confluence** and **repository-access mirroring**, both owed from the earlier plan.
- [ ] **Push the three commits on `test/smoke-every-plugin`.** They conflict with `FORMAT_TEMPLATES` in `scripts/consumer/smoke.mjs`; resolve that first.
- [ ] **Pre-commit feedback skill.** The proposal to offer the checks as a skill that gives the author and the model feedback before a commit is still open.
- [ ] **Trivy stays red** until the upstream Backstage release that moves `tar`; do not override `tar` to 8 and do not block a merge on it.
