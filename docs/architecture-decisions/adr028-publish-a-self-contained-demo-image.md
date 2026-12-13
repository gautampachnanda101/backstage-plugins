---
id: adrs-adr028
title: 'ADR028: Publish a self-contained demo image to GHCR and Docker Hub on every release'
description: One image that runs the whole demo with a single docker run, built from the packages just published to npm, tested, then pushed to both registries
status: accepted
date: 2026-12-13
---

> **Decision:** Every npm release also publishes one self-contained demo image, `decision-records-demo`, to
> `ghcr.io/gautampachnanda101` and to `docker.io/gautampachnanda`. A person runs it with
> `docker run -p 7007:7007`: no Postgres, no Vault, no folders to mount. The release workflow builds it from the
> versions it has just published, runs the smoke checks against it, and only then pushes it. GHCR uses the workflow's own
> token. Docker Hub needs a stored access token, which is the one exception to ADR025's rule of no stored publish secret.

## Context

`yarn docker:demo` already builds a production image of a stock Backstage app that installs the plugins through the
user guide (ADR025, TST-IMG-1). To run it a person needs this repository: a compose file, Postgres, a Vault container,
and the example repositories and settings mounted from the checkout. Nobody can try the plugins without cloning it, and
nothing keeps a published copy fresh.

## Decision

1. **One image, no companions.** The image is the stock image plus one layer: the example repositories (`/data/repos`),
   the example catalog and pre-built TechDocs (`/data/examples`) and the demo settings are copied in; the database is
   in-memory SQLite; there is no Vault, so pull requests are written to the local folder the demo already uses. The
   stock image is not modified (TST-IMG-1 still holds); the layer is `docker/demo/Dockerfile`.
2. **Built from npm.** The image is built after the npm publish, from the packages as published, so what people pull is
   what people install. It carries Tech Insights and search.
3. **Tested before it is pushed.** The same smoke checks as TST-REL-3, including search, run against the container
   started with a plain `docker run`. A failure stops the push.
4. **Two registries.** GHCR, because the workflow can push with its own `GITHUB_TOKEN` and no stored secret; Docker
   Hub, because most people look there first. Docker Hub has no equivalent of npm trusted publishing, so its push uses a
   repository secret (`DOCKERHUB_TOKEN`, a Read & Write access token, with `DOCKERHUB_USERNAME`). That job has no other secret, runs only on `main`
   after the packages are published, and is skipped with a warning when the secret is missing, so GHCR never waits on it.
   This is the only stored publish secret; npm publishing stays tokenless.
5. **Tags and platforms.** `<version of plugin-decision-records>` and `latest`, for `linux/amd64` and `linux/arm64`, built in one
   `docker buildx bake` (the arm64 half under emulation, because the app is JavaScript and only its native modules differ),
   with an SBOM and build provenance attached.
6. **A demo, not a product.** It signs in as a guest, reads sample repositories, and stores nothing. It reads the public
   example repositories live only when a person passes their own `GITHUB_TOKEN` at run time. No token of ours is ever in
   the image, a build argument or a log.

## Consequences

- Trying the plugins takes one command, and the image cannot drift from the release, because every release rebuilds it.
- The release takes longer: an image build and smoke test per platform follow the npm publish. A failed image does not
  undo the npm publish, so the image job is separate and can be re-run.
- Docker Hub adds one secret to manage. If it leaks, the damage is limited to pushing images to one repository, and it
  can be rotated without touching npm.
- About 120 MB of public example repository text is baked into the image; its licences travel with it (each checkout
  keeps its licence file).
- The in-memory database means the demo forgets everything on restart. That is intended; real use is described in
  `docs/user-guide/docker.md`.

## Revisit when

Docker Hub supports OIDC publishing from GitHub Actions (drop the secret), or the image is wanted for real use, which
would need a persistent database and a real sign-in provider, and so another decision.
