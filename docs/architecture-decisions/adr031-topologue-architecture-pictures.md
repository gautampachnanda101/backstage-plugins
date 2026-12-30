---
id: adrs-adr031
title: 'ADR031: Show a service’s architecture pictures from the files Topologue exports and commits'
description: A topologue plugin that reads a committed export folder, finds it by an immutable workspace uuid and never runs the topo CLI
status: accepted
date: 2026-12-30
---

> **Decision:** A new `topologue` plugin shows the pictures that [Topologue](https://github.com/gautampachnanda101/topologue)
> draws from a `.topo` workspace: on a service tab, on a system card and in an organisation gallery. It reads only the
> files `topo export` writes and commits, including `manifest.json`. It never runs `topo`, and it contains no Topologue
> code. It finds a workspace by a uuid that never changes, so moving or renaming files does not break it.

## Context

Topologue's value is its pictures: landscape, container, flow, security, data and decision views drawn from one text
model, with red, amber and green compliance from the owner's own rules. Nothing in Backstage shows them where the
service is. Topologue's SPEC §12 first planned a self-contained plugin inside its own repository; the owner chose this
repository instead, so it sits beside the other plugins and shares their conventions.

Two constraints came from the owner. The plugin must work from **committed exports only**, because a Backstage backend
that runs a CLI needs a runtime, a checkout and a sandbox, and CI already runs `topo export`. And it must not break when
people move files around.

## Overlap with plugins that exist (searched 2026-12-30)

- **Catalog Graph** (`@backstage/plugin-catalog-graph`) draws the relations between catalog entities, such as ownership
  and API use. It knows nothing of a service's internal containers, flows or compliance. This plugin does not redraw
  catalog relations.
- **Topology** (`@backstage-community/plugin-topology`) shows live Kubernetes workloads, read through the Kubernetes
  plugin. It shows what runs now; this plugin shows what the architecture says. The names are close, so the README and
  the tab title say "Architecture" and say so.
- Spotify's C4-style Architecture tab is not published as a package, as far as the search found. A search for a plugin
  that renders exported Structurizr or Topologue output found none. This was a web search, not an audit of every
  registry, so a later hit should be weighed against this record.

## Options considered

1. **Run `topo` in the backend.** Always fresh, but needs a runtime and a checkout, executes tool input on the server, and
   ties the plugin to one `topo` version.
2. **Embed Topologue's engine in the plugin.** One package, but the engine is under the BUSL-1.1 licence and this
   repository is Apache-2.0.
3. **Read the committed export.** Nothing to run, the licences stay apart, and the files are what CI already makes.

## Decision

Option 3.

- **Identity.** The workspace block holds `uuid "…"` (`topo uuid` writes it, and never changes it). The backstage export
  puts it in the `topologue.dev/workspace` annotation. A component names its workspace by that, not by a path.
- **Finding the files.** The remembered location first, then the annotation `topologue.dev/location`, then
  `architecture/manifest.json` beside the source, then a search of the source location for `manifest.json` files whose
  uuid matches. One match is stored; two are reported as ambiguous; none is reported as no export. The plugin never
  guesses.
- **The manifest.** `manifest.json` (`topologue-manifest/1`) lists the files with their hashes and the source files with
  theirs. It holds no date, so it is deterministic.
- **Out of date.** The plugin works out the same source hash from the source files and compares. When it cannot fetch
  them it says it cannot tell. It never shows a warning it cannot support.
- **Safe pictures.** Only files the manifest lists are served, after their hash is checked. An SVG is sanitised to drop
  scripts, event handlers and external references, and keeps `data-path`, `data-id`, `data-from` and `data-to` so
  elements can be picked. Every picture has a text form built from those attributes (CNV-A11Y-9).
- **Reading.** Through `UrlReaderService` only, so the integrations and `backend.reading.allow` apply.

## Consequences

- The picture is as fresh as the last commit of the export. A repository that does not commit its export shows "no
  export", with the command to make one.
- Two copies of a folder share a uuid. `topo scan` reports that, and the plugin shows "ambiguous" instead of choosing.
- Search across providers depends on `UrlReaderService.search`, whose glob behaviour differs by provider and is not yet
  tested against each. The annotation avoids it.
- Three packages to publish and maintain: `-common`, `-backend` and the frontend.
