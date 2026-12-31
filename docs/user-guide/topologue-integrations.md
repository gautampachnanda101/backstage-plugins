# Architecture with Tech Insights, search and organisation units

> **In short:** the Topologue plugin can also feed Tech Insights (facts and checks), search (workspaces and their
> elements) and the organisation page (the workspaces a unit owns). Each one is **optional**. Add it when you have
> the other plugin, and leave it out when you do not. Nothing breaks without it.

This page says what to install, in which order, and what to watch for. For the basics, read
[Architecture pictures](architecture.md) first.

## What you need first

Every integration reads from the Topologue backend, so get this working before you add any of them:

1. The `@gpachnanda/plugin-topologue-backend` plugin is added to your backend and the
   `@gpachnanda/plugin-topologue` plugin to your app.
2. At least one entity carries `topologue.dev/workspace` and has a committed export, and the **Architecture** tab shows
   its picture.
3. You waited for the first collection. Exports are read on a schedule (every 30 minutes by default,
   `topologue.schedule`). An entity that was never read is read the first time something asks for it, but after
   that its state can be up to one schedule behind the repository.

If step 2 does not work, none of the integrations will show anything, and that is correct.

## What each integration needs

| You want                          | Add this                                                                    | It also needs                                                                                                |
| --------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Facts and checks in scorecards    | `backend.add(import('@gpachnanda/plugin-topologue-backend/tech-insights'))` | Tech Insights backend, `@backstage-community/plugin-tech-insights-node`, and a fact checker that you install |
| Workspaces and elements in search | `backend.add(import('@gpachnanda/plugin-topologue-backend/search'))`        | Search backend, `@backstage/plugin-search-backend-node`, `@backstage/plugin-search-common`, a search engine  |
| A team's workspaces on its page   | Nothing to add. It shows when the Topologue backend answers.                | The org-units plugin, and entities whose owner is one of its groups                                          |

The packages in the last column are **optional peer dependencies**: installing the Topologue backend does not install
them, and a backend that does not add a module loads none of them. If you add a module without its package, the
backend cannot load the module, and Node names the package it could not find.

## Tech Insights

1. Install Tech Insights and a fact checker as its own guide says. The checks below use the `json-rules-engine` checker.
2. Add the module to the backend after Tech Insights: `backend.add(import('@gpachnanda/plugin-topologue-backend/tech-insights'))`.
3. Copy the settings from `tech-insights.defaults.yaml` (in the package folder, under `node_modules`) into
   `app-config.local.yaml`, and restart.

The module records four facts for each Component, System and Domain: `hasExport`, `exportState`, `exportCurrent` and
`hasOwner`. The defaults add two checks: **Has an architecture export** and **The architecture export is current**.

Things to know:

- **Unknown is not current.** `exportCurrent` is true only when the source files could be read and match. When one
  source file could not be fetched, or the manifest lists more than 200 source files, the answer is "cannot be told"
  and the check fails. The Architecture tab says "cannot be told" in the same case, so look there before you treat it
  as a fault in the export.
- **Only entities that name a workspace have facts.** An entity with no `topologue.dev/workspace` has no facts, so a
  scorecard shows no result for it, not a failure.
- **Facts are as fresh as two schedules together.** The export state comes from the last collection
  (`topologue.schedule`), and the fact retriever runs on its own `cadence`. After a change to an export, allow both.
- **Do not run it too often.** Working out whether an export is current fetches its source files. The default cadence
  is every 30 minutes, and the answer is kept for `topologue.sourceCacheSeconds` (300).
- **A failed page keeps the pages before it.** If the Topologue backend fails part way, the facts already read are
  kept and the log says so; the rest keep their last facts until those expire.
- **Rule results are not facts.** The manifest does not hold them, so there are none.

## Search

1. Install search and a search engine as its own guide says.
2. Add the module: `backend.add(import('@gpachnanda/plugin-topologue-backend/search'))`.
3. Optional: set `topologue.search.schedule` (default every 30 minutes, first run after 30 seconds).

Each workspace becomes one result of type `architecture`, and so does each element of its **first** picture. A result
opens the Architecture tab. An element result opens it with that element already picked.

Things to know:

- **The first picture only.** An element that appears only in another picture is not found. The text form of that
  picture on its own tab still lists it.
- **At most 500 elements for one workspace.** The rest are not indexed.
- **Results belong to their entity.** Each result names its entity as the resource to authorise, so when the
  permission framework is enabled for search, a person who may not read the entity does not see it.
- **Only entities that were collected are indexed.** The search run reads no source file, so it uses what the last
  collection found. An entity not yet collected has no results until it is.
- **Nothing is indexed until the first run.** A fresh start shows no results for about the first 30 seconds plus the
  time the first run takes. If the Topologue backend was not ready, the next run fills them in.

## Organisation units

Open the **Organisation** page. When the Topologue backend answers, a unit that owns workspaces shows
**Architecture (n)**. Open it to see each workspace with a link to its tab and one of these, in words:
Export found, No export found, Two workspaces share this id, Unsupported export version, Export cannot be read,
No workspace id, No source location, or Could not be read.

Things to know:

- **It says "found", not "current".** A list reads no source file. The tab tells you whether the export is current.
- **Units are catalog groups.** A unit is asked about as `group:default/<unit id>`. An entity counts for a unit when
  the catalog says it is owned by that group or by a group of a unit below it. The decision-records catalog module
  writes those groups, or you can have your own groups of the same names. An entity whose owner is any other group is
  not listed.
- **At most 50 units on a page ask.** The first 50 units of the tree list their workspaces, and the rest show nothing.
- **At most 50 units below a unit are asked about.** A unit with more than 50 units below it lists the workspaces of
  the first 50 only.
- **At most 100 workspaces are listed for a unit.**
- **You see what you may see.** The list is read as the signed-in person, so an entity they cannot read is left out.
- **A unit that owns none shows nothing.** So does a unit when the Topologue backend is missing or answers an error.

## When something does not show

| What you see                                                  | Check                                                                                                                                     |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| No facts for an entity                                        | The entity has `topologue.dev/workspace`, and its kind is Component, System or Domain.                                                    |
| `exportState` is `no-export`                                  | The Architecture tab says why: [troubleshooting](troubleshooting.md).                                                                     |
| The backend log says "The topologue backend is not installed" | The Topologue backend is not added to this backend, or it is added after the module. Add it, and restart.                                 |
| The log says "The topologue backend answered 401" or 403      | A module calls the Topologue backend with a service token. Check that backend-to-backend authentication is set up as Backstage describes. |
| No search results                                             | The first run has not happened, or the log shows the line above. Check `topologue.search.schedule`.                                       |
| No **Architecture (n)** on the Organisation page              | Open the Architecture menu entry. If that fails too, the Topologue backend is not running.                                                |

## What does not need anything

The Architecture tab, the menu entry, the card and the Catalog diagram work with none of the above installed.
