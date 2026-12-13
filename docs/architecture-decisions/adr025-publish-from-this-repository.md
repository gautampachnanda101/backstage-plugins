---
id: adrs-adr025
title: 'ADR025: Publish to npm from this repository, under our own scope'
description: Packages are named @gpachnanda/*, released from this repository with changesets, and proven on a clean Backstage app in Docker before every release
status: accepted
date: 2026-12-04
---

> **Decision:** The nine packages are published to npmjs.com under the `@gpachnanda` scope, from this
> repository, by a GitHub Actions release workflow driven by changesets. Before anything is published, a Docker
> job installs the packed packages into a fresh Backstage app and runs the end-to-end suite against it. Every
> document in the repository names these packages and this repository. This **changes ADR002**: the community-plugins
> workspace is no longer the only route.

## Context

ADR002 targeted `backstage/community-plugins` and the `@backstage-community` scope. The community-plugins
documentation says:

- a plugin proposal issue must stay open for at least 14 days and be accepted by the maintainers' SIG before a plugin
  PR is opened;
- only that repository's workflow publishes to `@backstage-community`;
- initial review takes two to three weeks.

The owner wants to publish from this repository now. Nobody outside the Backstage maintainers can publish to
`@backstage-community`, so the packages need a scope the owner controls. The upstream route stays possible.

## Decision

1. **Scope.** Every package is `@gpachnanda/<name>`, with the same names as before after the scope
   (`plugin-decision-records`, `plugin-org-units-backend`, and so on). The `backstage.pluginPackages` lists change
   with them.
2. **Registry.** npmjs.com, public access, with npm provenance. End users need no token and no `.npmrc` entry.
3. **Metadata.** `repository.url` is this repository and `repository.directory` is `plugins/<folder>`. `homepage`
   and `bugs` point at this repository.
4. **Release.** Changesets stay, for choosing the bump and writing the changelog: `yarn changeset version` raises the
   versions in a pull request that a person reviews. `release.yml` runs on every push to `main`. It compares each
   package's version with the previous push (`scripts/release-plan.mjs`) and publishes only the packages whose stable
   `X.Y.Z` version went up. Publishing uses npm trusted publishing: the job has an OIDC identity (`id-token: write`),
   the packages are published with `--provenance --ignore-scripts` after a dry run, and **no npm token is stored**.
   Authentication failures stay visible; there is no fallback to another login. A version that npm already serves is
   skipped and logged, so a release that stopped half way can be run again, and every other failure fails the release.
   The job that installs and builds has no publish identity: it packs the packages, and the job that has the identity
   publishes those tarballs after a dry run of every one. It never runs on a pull request. This follows the owner's `agent-skills` repository.
5. **Proof before publish.** The consumer test (SPEC-10 §6) packs the packages, publishes them to a throw-away
   registry in Docker, installs them into a fresh `@backstage/create-app` app, and runs the end-to-end suite
   against it. The release workflow does not publish unless that job passed on the same commit.
6. **End-user guide.** `docs/user-guide/` explains installation, configuration and use in plain language. The
   consumer test follows the guide's install steps, so a guide that has gone wrong fails the build.
7. **Upstream later.** Moving to community-plugins would mean renaming the scope again. That is a new ADR, not a
   change to this one. The proposal task (M9-T5) is optional.

## Consequences

- The scope is the owner's npm user name (`@gpachnanda`, the same scope as the `agent-skills` package; the GitHub name
  `gautampachnanda101` is not an npm scope), so the packages are published under a personal account. Moving them
  to an organisation later means a rename and a deprecation notice on the old names.
- A release needs no secret. It needs a maintainer to configure a trusted publisher for each package on npmjs.com
  (this repository, workflow `release.yml`), and to publish the first version by hand, because npm can only be told
  to trust a package that exists. Merging the version bump is then the release approval, and a published version can
  never be reused.
- The consumer test costs a few minutes of CI time on each pull request and is the only check that sees the
  packages the way an end user does.
- Two ADR plugins can co-exist for end users; the README explains when to choose which (ADR002).
