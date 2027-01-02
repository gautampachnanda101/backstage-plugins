# Install and try it

> **In short:** add five packages to your Backstage app (three for the backend, two for the frontend), switch them on,
> and point them at a folder of sample records. About ten minutes. When it works,
> [connect your real repositories](connect-github.md).
>
> To look around first without changing your app, [run the demo container](docker.md): one `docker run` command.

## Before you start

You need:

- a Backstage app that uses the **new backend system** and the **new frontend system**. Apps made with a recent
  `npx @backstage/create-app` already do. These plugins were tested with Backstage 1.58.0;
- **Node 24 or 26**, and **Yarn**;
- a place to run it. Your own computer is fine. By default Backstage keeps its data in memory, so it forgets
  everything when you stop it. That is fine for trying.

The commands below run from the top folder of your Backstage app, the one that holds `packages/` and
`app-config.yaml`.

## Step 1. Add the packages

Add the three core packages to the backend, which is the part of Backstage that runs on the server:

```sh consumer-step
yarn --cwd packages/backend add @gpachnanda/plugin-catalog-backend-module-decision-records @gpachnanda/plugin-decision-records-backend @gpachnanda/plugin-org-units-backend
```

Then add the two pages to the app, which is the part you see in the browser:

```sh consumer-step
yarn --cwd packages/app add @gpachnanda/plugin-decision-records @gpachnanda/plugin-org-units
```

## Step 2. Switch them on in the backend

Open `packages/backend/src/index.ts`. Just above the last line, `backend.start();`, add these lines:

```ts consumer-edit file="packages/backend/src/index.ts" before="backend.start();"
// Decision records: the organisation tree, the catalog module that finds records, and the backend
backend.add(import('@gpachnanda/plugin-org-units-backend'));
backend.add(
  import('@gpachnanda/plugin-catalog-backend-module-decision-records'),
);
backend.add(import('@gpachnanda/plugin-decision-records-backend'));
```

The frontend needs no code. Backstage finds installed plugins by itself once you set `app.packages` to `all`
in the next step.

## Step 3. Add your settings

Create a file called `app-config.local.yaml` in the top folder of the app, or open it if you have one. Backstage
reads it on top of `app-config.yaml` when you run it on your computer. It is also the right place for anything
you do not want to share, because it is not committed to git.

```yaml consumer-edit file="app-config.local.yaml" append
app:
  # Show every plugin that is installed in packages/app
  packages: all

catalog:
  # Backstage refuses kinds it does not know. This keeps the usual kinds and adds ADR and RFC.
  rules:
    - allow:
        [
          Component,
          System,
          API,
          Resource,
          Location,
          Domain,
          Group,
          User,
          ADR,
          RFC,
        ]

decisionRecords:
  privacy:
    # Names from git are never stored as they are. They are scrambled with this value first.
    # Use a long random string of your own, and keep it. At least 8 characters.
    identitySalt: replace-me-with-a-long-random-string
  dev:
    localRepos:
      # For trying things out only. Read records from folders on this computer, not from GitHub.
      # Backstage ignores this in production.
      enabled: true
      root: ../../fixtures/repos
      outDir: ../../fixtures/out
      hostAlias: github.com
  discovery:
    repos:
      - https://github.com/acme/payments-api
```

What each part does:

- `app.packages: all` makes the Decisions pages and the organisation page appear.
- `catalog.rules` tells the catalog that ADR and RFC records are allowed. Without this line, records are
  found but silently dropped.
- `decisionRecords.privacy.identitySalt` is required. Backstage will not start without it.
- `decisionRecords.dev.localRepos` points at a folder, so you can try everything before you give Backstage any
  access to GitHub. The folder `fixtures/repos/acme/payments-api` stands in for the repository
  `https://github.com/acme/payments-api`.
- `decisionRecords.discovery.repos` lists the repositories to read.

## Step 4. Make a sample repository

Create the folder `fixtures/repos/acme/payments-api` in the top folder of your app. It plays the part of a
repository. Put two files in it.

First, a small file that says who owns the records:

```yaml consumer-edit file="fixtures/repos/acme/payments-api/.backstage/decisions.yaml" append
owner: group:default/payments
```

Then your first record. Records are ordinary Markdown files in `docs/adr`. The number in the file name
(`0001`) is the record's number:

```md consumer-edit file="fixtures/repos/acme/payments-api/docs/adr/0001-use-postgresql.md" append
---
status: accepted
date: '2026-01-15'
decision-makers: ['ana']
---

# Use PostgreSQL for the payments data

## Context and Problem Statement

The payments service needs a database that supports transactions and that the team already knows how to run.

## Considered Options

- PostgreSQL
- MySQL
- A document database

## Decision Outcome

We chose PostgreSQL. The team runs it today, it supports the transactions we need, and we can move away from
it later if we must.
```

## Step 5. Start it

```sh
yarn start
```

Wait about a minute, then open <http://localhost:3000>. Sign in as **Guest**.

## Step 6. Check that it works

- Open **Decisions** in the sidebar. You should see one record, "Use PostgreSQL for the payments data".
  Records appear about 15 seconds after the backend starts.
- Open the record. You see its text, its status "accepted", and the owner.
- Open **Catalog** and choose the kind **ADR**. The same record is listed there.
- Open **Organisations** in the sidebar. The tree is empty. [Settings](configure.md) shows how to add units.

If a page is empty or something fails, see [troubleshooting](troubleshooting.md).

### See which versions are installed

Backstage has a plugin for this, DevTools. Add `@backstage/plugin-devtools` to the app and
`@backstage/plugin-devtools-backend` to the backend (`backend.add(import('@backstage/plugin-devtools-backend'))`).
Its **Info** tab lists the Backstage version and the packages the app depends on, with their versions. DevTools
reads them from the `yarn.lock` and `backstage.json` files at the root of the app, so they must be there when the
backend runs. It lists `@backstage` and `@internal` packages by default; add ours to the list in `app-config.yaml`
(a package is listed when its name starts with one of the prefixes):

```yaml
devTools:
  info:
    packagePrefixes:
      - '@gpachnanda/'
```

The Info tab needs the `devtools.info` permission, so if you use the permission framework, allow it for the people
who should see it.

## Next

When this works, [connect your real repositories](connect-github.md). You then remove the `dev` block and the
fake `acme` repository from your settings.
