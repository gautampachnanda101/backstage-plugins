---
id: adrs-adr032
title: 'ADR032: Draw a System or Domain from the catalog with Topologue, when Topologue is installed'
description: A topologue backend that turns catalog entities and their decisions into a Topologue workspace and draws it, with Topologue as an optional dependency
status: accepted
date: 2026-12-30
---

> **Decision:** The `topologue` plugin also draws what is in the Backstage catalog. For a System or a Domain it writes a
> Topologue workspace from the catalog's entities, their relations and the decision records that decide them, and shows
> it as a picture and as text. The `.topo` text is always available. The picture is drawn in process by Topologue's
> `render()` when the optional package `@gpachnanda/topologue` is installed, and the plugin works without it. This
> amends ADR031, which said the plugin never runs Topologue.

## Context

Decisions are first-class citizens in Backstage through the decision-records plugin: an ADR is a catalog entity with a
`decisionFor` relation to what it decides. The owner's direction is that this plugin's job is to use Topologue's
diagram features to visualise what is in the Backstage backend, at runtime or by post-processing, and not only to show
files that someone committed.

A spike on 2026-12-30 (not kept in the repository) showed:

- Catalog names collide across kinds (a Component and an API can both be `payments-api`), so generated ids must carry
  the kind.
- `topo` drew 10, 100 and 300 elements in 79, 91 and 149 ms, including starting a process, and a hostile title with a
  quote, a newline and a `<script>` tag stayed text in the picture when each name was quoted with `JSON.stringify`.
- Topologue's `decision` block accepts any string, such as an entity reference, warns that the record file was not
  found, and draws a decision log.
- Topologue now has `render(text)`, which draws in process with no file and no command.

## Options considered

1. **Generate `.topo` only.** Always works. A picture appears only after someone runs `topo export`.
2. **Run the `topo` program from the backend.** A live picture, but it needs the program on the server and a process for
   each draw.
3. **Draw in process with Topologue's library.** A live picture with no process. It needs the npm package.
4. **Draw inside this plugin.** No dependency, but it rebuilds what Topologue does.

## Decision

Options 1 and 3, with option 3 optional. Not 2 and not 4.

- **The text is the base.** A pure function in `-common` turns a graph of catalog entities into `.topo` text. Every name
  and description is quoted so it stays text. Ids are qualified by kind and stable.
- **The picture is optional.** The backend loads `@gpachnanda/topologue` with a dynamic import when it first needs a
  picture. If it is not installed, the answer says so and still gives the text. The package is an optional peer
  dependency, so installing the plugin never installs it.
- **Licence.** Topologue is under the Business Source License 1.1, and using it is subject to those terms like any other
  BUSL software. This plugin stays Apache-2.0, contains none of Topologue's code, and does not install it. An adopter
  who adds the package accepts its terms knowingly, and the plugin's README says so.
- **Access.** The catalog is read with the caller's own credentials, so a person sees only what they may see.
- **Bounds.** The catalog is read in pages, at most `maxEntities` entities (default 300) go into a diagram, and a
  larger scope is cut with a note that says how much was left out.
- **Decisions.** An ADR that has a `decisionFor` relation to an entity in the diagram becomes a `decision` block that
  affects it, named by its entity reference, so Topologue draws the decision log. The warning that the record file was
  not found is expected and is not shown to people.
- **Committed exports stay.** ADR031's reading of committed exports is unchanged and is the way to see pictures without
  the optional package.

## Consequences

- Without the package a host sees the `.topo` text and any committed export, which is what ADR031 gave.
- A drawing takes about 10 ms for a small scope and about 150 ms for 300 elements on the calling thread, so results are
  cached by the hash of the text.
- The catalog gives Topologue fewer facts than an owner's own workspace (no flows, no rules, no owners beyond the
  catalog's). The picture is a view of the catalog, not a replacement for a workspace.
- `render()` has to be published in `@gpachnanda/topologue` before the optional package does anything for adopters.
