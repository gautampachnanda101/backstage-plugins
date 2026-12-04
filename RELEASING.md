# Releasing

Packages are published to npmjs.com under `@gautampachnanda101` from this repository (ADR025). You normally do not
publish by hand: merging to `main` does it through the release workflow.

## One-time setup

1. Own the npm scope `@gautampachnanda101` (your npm user name or an organisation with that name).
2. Create an npm automation token that can publish to the scope, and save it as the repository secret `NPM_TOKEN`.
3. Allow GitHub Actions to create pull requests (Settings, Actions, General, Workflow permissions).
4. Optional, for the live GitHub test: see [docs/user-guide/connect-github.md](docs/user-guide/connect-github.md)
   and the `LIVE_GITHUB_*` variables in SPEC-05 (SCM-ALL-13).

## Each release

1. Every pull request that changes a published package includes a changeset (`yarn changeset`).
2. When such a pull request merges to `main`, the release workflow first runs the consumer test: it installs the
   packed packages into a fresh Backstage app in Docker and checks the app. If that fails, nothing is published.
3. If it passes, the workflow opens or updates a pull request named "Version Packages".
4. Merge that pull request. The workflow publishes every changed package, with npm provenance, and tags the release.

## Checking a release before it ships

Run the same test locally. It needs Docker:

```sh
node .yarn/releases/yarn-4.19.0.cjs build:all
node .yarn/releases/yarn-4.19.0.cjs test:consumer
```

The consumer test also runs weekly, so a new Backstage release that breaks the packages shows up before users do.

## If a bad version is published

Publish a fixed version. Do not unpublish. Mark the bad version with `npm deprecate` and a short reason.
