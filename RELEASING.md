# Releasing

Packages are published to npmjs.com under `@gpachnanda` from this repository (ADR025). You normally do not
publish by hand: merging to `main` does it through the release workflow.

## One-time setup

Do this for every new package too: npm trusted publishing cannot publish a package's first version, so the release workflow stops in its plan job, naming the package, until the steps below are done for it. A test fails when either script's package list differs from `plugins/`.

1. Own the npm scope `@gpachnanda`. It is your npm user name, so nothing needs creating.
2. Publish the first version of each package by hand (`scripts/bootstrap-publish.sh` does it, and `scripts/trust-publishers.sh` does step 3), logged in to npm: `yarn build:all`, then for each package
   `yarn workspace <name> pack --out <file>` and `npm publish <file> --access public`.
3. For each package, on npmjs.com open Settings, Trusted Publisher, and add GitHub Actions with this
   repository (`gautampachnanda101/backstage-plugins`) and the workflow file `release.yml`. No token is stored
   anywhere: the workflow proves who it is to npm with a short-lived identity.
4. Optional, for the live GitHub test: see [docs/user-guide/connect-github.md](docs/user-guide/connect-github.md)
   and the `LIVE_GITHUB_*` variables in SPEC-05 (SCM-ALL-13).

## Each release

1. Every pull request that changes a published package includes a changeset (`yarn changeset`).
2. To release, run `yarn changeset version` in a pull request. It raises the package versions and writes the
   changelogs. Review and merge it.
3. On the merge to `main` the release workflow first runs the consumer test: it installs the packed packages into a
   fresh Backstage app in Docker and checks the app. If that fails, nothing is published.
4. If it passes, the workflow compares each package's version with the previous push and publishes only the ones
   that went up, or whose version npm does not serve yet, with npm provenance. A version that goes down, or is not a plain `X.Y.Z`, stops the release. A
   package that is not on npm yet stops it at once (see One-time setup). A package that is not on npm and has no new version does not stop it, but every run names it in a
   warning, so a package that was never published cannot stay missing unnoticed.
5. One job installs and builds and packs the packages; another, which alone holds the publish identity, publishes
   those tarballs. It dry-runs every package before publishing any. If a release stops half way, fix the cause and
   re-run the Release job: a version that npm already serves is skipped.

## Checking a release before it ships

Run the same test locally. It needs Docker:

```sh
node .yarn/releases/yarn-4.19.0.cjs build:all
node .yarn/releases/yarn-4.19.0.cjs test:consumer
```

The consumer test also runs weekly, so a new Backstage release that breaks the packages shows up before users do.

## If a bad version is published

Publish a fixed version. Do not unpublish. Mark the bad version with `npm deprecate` and a short reason.
