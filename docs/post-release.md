# After the release

Work that was left until the release that carries the Topologue integrations is out. Each item says why it waits and what done looks like. Tick an item off here when it is done, and delete the page when the list is empty.

## Publish and prove

- [ ] **Merge the version pull request** that the release workflow opens for the Topologue, org-units and decision-records changes, and let CI publish. The three Topologue packages are already on npm (0.1.0), so later releases publish from CI. Done when the new versions and their tags exist.
- [ ] **Prove the published demo image.** Pull the new `decision-records-demo` image and check the ADR formats (`FORMAT_TEMPLATES` in `scripts/consumer/smoke.mjs`), the Architecture tab and card, the picture links to catalog entities, search for workspaces and elements, and a team's architecture on `/organisations`.
- [ ] **Consumer and image smoke for the Topologue integrations.** The `tech-insights` and `search` subpaths and the org-units architecture list are not in the 0.1.0 packages on npm, so the consumer test cannot install them yet. Once the release is out, add the `tech-insights` and `search` subpaths and the org-units architecture list to the smoke test.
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
- [ ] **SonarCloud warning in `scripts/verify.mjs`:** `DOCS_ONLY` should be a `Set` and use `.has()` instead of `.includes()`. Change it, and keep `T-GATE-5` green.

## Waiting on other projects

Trivy stays red for the four findings below, because the fix is in a package we do not control. Do not override a version and do not add a `.trivyignore` entry, and do not hold a merge for it. Trivy is not a required check. Checked on 2027-01-01.

- [ ] **`tar` 7.** Backstage already moved to `tar` 8 in `@backstage/backend-defaults` 0.20 (backstage/backstage#37318). What is left is `@backstage-community/plugin-tech-insights-backend` 3.4.0, which still asks for `backend-defaults` 0.19. Its next release, 3.5.0, is in the open pull request [backstage/community-plugins#13065](https://github.com/backstage/community-plugins/pull/13065), which needs a maintainer's approval. Dependabot should then open the bump, because it is a minor version. Done when Trivy no longer lists `tar` 7. `@yarnpkg/core` and `node-gyp` also ask for `tar` 7, and I have not checked whether they clear with it.
- [ ] **`js-yaml` 4.3.2.** `swagger-ui-react` pins it exactly. The maintainers agreed this is a problem ([swagger-api/swagger-ui#11039](https://github.com/swagger-api/swagger-ui/issues/11039)), and a Dependabot pull request that moves it to 4.3.3 is open ([#11207](https://github.com/swagger-api/swagger-ui/pull/11207)). Done when a `swagger-ui-react` release carries it and our lockfile takes that release. `@backstage/plugin-api-docs` asks for `^5.27.1`, so it should follow without a change from us.
- [ ] **`react-router` 6.30.6.** The fix exists only in version 7. Backstage has no date for it: the issue was closed as not planned, and a maintainer said on 2026-07-30 that it "will likely be a while" (backstage/backstage#27927). `@backstage/frontend-plugin-api` already accepts `^6.30.2 || ^7.18.3`, but `@backstage/core-app-api` and `@backstage/plugin-catalog` still ask for `^6.30.2`. Dependabot skips major versions, so a person has to watch this. Done when Backstage's core packages accept version 7: then widen the `react-router-dom` range in `cbom`, `decision-records`, `org-units` and `topologue`, and test them against it. I have not checked whether the finding can be exploited in a Backstage app, because it is about server-side rendering.
- [ ] **`domutils` 2.8.0.** The fix is in version 4.1.0. It comes in through `css-select` 4 and `htmlparser2` 6, and I have not traced which package asks for those. Find that first.
