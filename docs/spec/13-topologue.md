---
id: SPEC-13
title: Architecture pictures from Topologue exports
package: '@gpachnanda/plugin-topologue-common'
depends_on: [SPEC-00]
adrs: [ADR031, ADR032, ADR017, ADR011]
milestone: M11
req_prefix: TOPO
---

# SPEC-13 · Architecture pictures from Topologue exports

> **Summary:** The `topologue` plugin shows the pictures that `topo export` wrote and committed, finds them by an
> immutable workspace uuid, says when they are out of date, and never runs `topo` (ADR031).

## 1. The manifest

`manifest.json` is written by `topo export --out`. Its shape is `topologue-manifest/1`:
`workspace {id, uuid|null, title}`, `tool {name, version}`, `formats`, `source {root, files[{path, sha256}], sha256}`
and `files[{format, path, sha256}]`.

- **TOPO-MAN-1** MUST accept only a document whose `schema` is `topologue-manifest/1`, and refuse another version as
  `unsupported` and anything else as `invalid`, with a message that does not repeat the document.
- **TOPO-MAN-2** MUST refuse a manifest with more than 2000 files, a `files` path that is absolute, has a `..` part or
  a backslash, a source path or `source.root` that is absolute or has a backslash, a hash that is not 64 hexadecimal
  characters, or a `uuid` that is not a UUID. A source path may start with `..`, because a workspace can import one
  from beside it; it is fetched only when it stays inside the source location (TOPO-STALE-1).
- **TOPO-MAN-3** MUST keep only the fields above, each text cut at 200 characters.

- [x] **T-TOPO-MAN-1** a manifest of this version is read, another version is `unsupported`, anything else is `invalid`, and no message repeats the document (TOPO-MAN-1)
- [x] **T-TOPO-MAN-2** each way of breaking TOPO-MAN-2 is refused
- [x] **T-TOPO-MAN-3** only the named fields are kept, and long text is cut (TOPO-MAN-3)

## 2. Finding the export

A component names its workspace with `topologue.dev/workspace: <uuid>`. Optionally
`topologue.dev/location` gives the folder or the manifest, as a URL or a path below the component's source location.

- **TOPO-FIND-1** MUST try, in order: the location remembered from the last success, `topologue.dev/location`, then
  `architecture/manifest.json` below the source location. A candidate counts only when its manifest has the component's
  uuid.
- **TOPO-FIND-2** MUST, when none of those holds the uuid, search the source location for `manifest.json` files and read
  those that are ours. One with the uuid is the export and its location is remembered. Two are `ambiguous`. None is
  `no-export`. The plugin MUST NOT choose between candidates.
- **TOPO-FIND-3** MUST refuse a relative path that leaves the source location, and read files through
  `UrlReaderService` only.
- **TOPO-FIND-4** MUST say `no-uuid` for a component with no `topologue.dev/workspace` and `no-source` for one with no
  source location.
- **TOPO-FIND-5** MUST fall back to the search only when the provider supports it, and say so when it does not.

- [x] **T-TOPO-FIND-1** the remembered location, the annotation and the default are tried in that order, and one with another uuid is passed over (TOPO-FIND-1)
- [x] **T-TOPO-FIND-2** one match is stored, two are `ambiguous`, none is `no-export`, and the plugin never picks (TOPO-FIND-2)
- [x] **T-TOPO-FIND-3** a path that leaves the source location is refused (TOPO-FIND-3)
- [x] **T-TOPO-FIND-4** a component with no uuid, or with no source location, gets those states (TOPO-FIND-4)
- [x] **T-TOPO-FIND-5** a provider without search is told so, and does not fail (TOPO-FIND-5)

## 3. Collecting

```yaml
topologue:
  schedule: { frequency: { minutes: 30 }, timeout: { minutes: 10 } }
  maxManifestBytes: 2097152
  maxFileBytes: 5242880
```

- **TOPO-COL-1** MUST, on the schedule, read the manifest of every catalog entity with `topologue.dev/workspace`, a page
  of the catalog at a time, and keep the state: `ok`, `no-export`, `ambiguous`, `unsupported`, `invalid`, `no-uuid`,
  `no-source` or `error`. A stored message MUST NOT repeat a file's content or a credential.
- **TOPO-COL-2** MUST read a manifest again only when its etag changed, and forget entities that left the catalog.
- **TOPO-COL-3** MUST read the manifest of an entity when it is first asked for and was never collected.
- **TOPO-COL-4** MUST NOT fetch pictures or source files when collecting.

- [x] **T-TOPO-COL-1** every state is recorded, and a message repeats no content (TOPO-COL-1)
- [x] **T-TOPO-COL-2** an unchanged etag reads nothing again, and a removed entity is forgotten (TOPO-COL-2)
- [x] **T-TOPO-COL-3** an entity never collected is read when first asked for (TOPO-COL-3)
- [x] **T-TOPO-COL-4** collecting fetches no picture and no source file (TOPO-COL-4)

## 4. Out of date

- **TOPO-STALE-1** MUST work out the source hash the way `topo` does: sha256 over `<path>\n<sha256 of the text with CRLF
read as LF>\n` for each source file, sorted by path as code units, and compare it with `source.sha256`. Source files
  are found from the manifest's folder by `source.root`, and one that would leave the source location is not fetched, so
  the result is `unknown` (TOPO-STALE-2). A manifest that lists more than 200 source files is `unknown`, and the answer
  is kept for `sourceCacheSeconds` (default 300) so a page does not fetch every time.
- **TOPO-STALE-2** MUST report `current`, `out-of-date`, or `unknown` when any source file cannot be fetched. It MUST NOT
  report `out-of-date` for an `unknown`.

- [x] **T-TOPO-STALE-1** the hash matches the one `topo` writes, including with CRLF files and unsorted input (TOPO-STALE-1)
- [x] **T-TOPO-STALE-2** a changed file is `out-of-date`, an unfetchable one is `unknown`, never `out-of-date` (TOPO-STALE-2)

## 5. Serving a file

| Route                                            | Returns                                                                                 |
| ------------------------------------------------ | --------------------------------------------------------------------------------------- |
| `GET /entities/:ns/:kind/:name`                  | state, workspace, tool version, formats, files, and `current`/`out-of-date`             |
| `GET /entities/:ns/:kind/:name/files/*`          | one file the manifest lists: SVG sanitised, other text as it is, otherwise a download   |
| `GET /entities/:ns/:kind/:name/text?file=<path>` | the text form of one picture: its elements and connections                              |
| `GET /workspaces?offset&limit`                   | a page of the catalog entities that name a workspace, with their state; no file is read |

- **TOPO-FILE-1** MUST serve only a path the manifest lists, and answer 404 for any other, before reading anything.
- **TOPO-FILE-2** MUST check the file's sha256 against the manifest, and answer `integrity` instead of the file when it
  differs. A file over `maxFileBytes` is refused.
- **TOPO-FILE-6** MUST answer a file it will not serve with a status that says why: 404 when the entity has no export or
  the manifest does not list it, 502 when the source cannot be read, 413 when it is over `maxFileBytes`, 409 when its
  hash differs and 422 when it is not a picture that can be made safe. A served file carries `X-Content-Type-Options:
nosniff` and a `Content-Security-Policy` that allows no script, so a browser that opens it directly runs nothing.
- **TOPO-FILE-3** MUST sanitise an SVG: remove `script`, `foreignObject`, `iframe`, `object`, `embed`, `image` and
  `use` elements that point outside the document, every `on…` attribute, every `href` that does not begin with `#`,
  every `style` value with `url(` or `@import`, and every comment and processing instruction. It MUST keep `id`,
  `class`, `data-*`, `aria-*`, `role` and text.
- **TOPO-FILE-4** MUST answer 404 for an entity the caller cannot read, the same as for one that does not exist, and
  paginate every list (`limit` at most 100).
- **TOPO-FILE-5** MUST return a path or address without a query string or user information.

- [x] **T-TOPO-FILE-1** a path the manifest does not list is 404 and nothing is read (TOPO-FILE-1)
- [x] **T-TOPO-FILE-2** a file whose hash differs is `integrity`, and an oversize file is refused (TOPO-FILE-2)
- [x] **T-TOPO-FILE-3** each thing TOPO-FILE-3 removes is removed, and each thing it keeps is kept
- [x] **T-TOPO-FILE-4** an unreadable entity is 404 as a missing one is, and lists are paginated (TOPO-FILE-4)
- [x] **T-TOPO-FILE-6** each reason a file is not served has its own status, and a served file carries the headers (TOPO-FILE-6)
- [x] **T-TOPO-FILE-5** no address returned has a query string or user information (TOPO-FILE-5)

## 6. The text form

- **TOPO-TEXT-1** MUST build, from a sanitised SVG, the list of its elements (`data-path`, `data-id`, title text) and of
  its connections (`data-from` to `data-to`, with the label), so that every picture has an equivalent in words
  (CNV-A11Y-9).

- [x] **T-TOPO-TEXT-1** a picture with elements and connections gives both lists, and a picture with none says so (TOPO-TEXT-1)

## 7. The Architecture tab

`@gpachnanda/plugin-topologue` adds an **Architecture** tab to a Component, System or Domain that has a workspace.

- **TOPO-UI-1** MUST list the exported pictures (the SVG files) by their view name, show the chosen one, and let it be
  chosen by `?view=<file>`.
- **TOPO-UI-2** MUST show each picture with a **Picture** and **Text** switch, the text form being TOPO-TEXT-1.
- **TOPO-UI-3** MUST show a banner when the export is out of date, and a different one when that cannot be told (never
  the warning in that case), with the version of `topo` that wrote the export.
- **TOPO-UI-4** MUST say why there is nothing to show: no uuid (and `topo uuid`), no export (and the `topo export`
  command), ambiguous (and where the two are), unsupported, invalid, or an error.
- **TOPO-UI-5** MUST let a person pick an element in the picture, by pointer or by keyboard, and show its path and, when
  a catalog entity carries the same `topologue.dev/path`, a link to it.
- **TOPO-UI-6** MUST zoom with buttons as well as the mouse, and never rely on colour alone (ADR017).
- **TOPO-UI-7** MUST say, for every element, whether the catalog has an entity for it, before it is picked and in words as
  well as by an underline: the name of a box ends with "In the catalog" or "Diagram only", and the text form says "in the
  catalog" or "diagram only" for each element. It MUST read the catalog once for the whole picture (a page of 500 at a
  time, ADR011), not once for each pick, and say nothing about the catalog until that read is done. An element with no
  entity MUST be explained as one that appears only in the diagram, with the annotations that would link it, and not as an
  error. The panel for the picked element MUST be announced to a screen reader (`aria-live`) and sit above the picture.
- **TOPO-LINK-5** MUST list, search and link only the kinds that have an Architecture tab (`component`, `system`,
  `domain`), so that no link leads to a tab that is not there. An element whose entity is of another kind (a `Resource`
  such as a datastore) is still linked from the box panel, to that entity's page.

- [x] **T-TOPO-UI-1** the pictures are listed, one is shown and `?view=` chooses it (TOPO-UI-1)
- [x] **T-TOPO-UI-2** the Text switch shows the text form (TOPO-UI-2)
- [x] **T-TOPO-UI-3** the banner shows for out of date and a different one for unknown, never both (TOPO-UI-3)
- [x] **T-TOPO-UI-4** each reason for nothing to show has its own words and command (TOPO-UI-4)
- [x] **T-TOPO-UI-5** an element is picked by pointer and by keyboard and its path is shown (TOPO-UI-5)
- [x] **T-TOPO-UI-7** every element says whether it has a catalog entity, the read is once, a failed read marks none, and an element without one is explained (TOPO-UI-7)
- [x] **T-TOPO-UI-6** zoom works with buttons, and each state has a word as well as a colour (TOPO-UI-6)

## 8. Beyond the tab

- **TOPO-LINK-1** MUST add an **Architecture** entry to the menu, whose page lists every entity that names a workspace with
  its export in words (a list reads no source file, so it says the export is found, and the tab says whether it is
  current) and a link to its tab, paginated; and a card on the overview of such an entity with its first picture and a
  link to the tab. Both give every state a word as well as a colour.
- **TOPO-LINK-2** MUST link the Architecture tab to the Cryptography tab of the same entity when the cbom plugin has read a
  bill of materials for it. The check is optional: without the cbom plugin, or on any error, no link is shown and
  nothing else changes.
- **TOPO-LINK-3** Decisions are first-class catalog entities, so the plugin does not link Topologue's `decision` blocks to
  them. It draws the catalog's decisions instead (TOPO-CAT-4).
- **TOPO-LINK-4** MUST treat every link to another plugin as progressive enhancement (§10): it works when that plugin is
  installed, and when it is not, or answers an error, nothing changes and nothing is reported as an error.

- [x] **T-TOPO-LINK-1** the page lists the workspaces, the card shows the first picture, each with its states in words (TOPO-LINK-1)
- [x] **T-TOPO-LINK-4** the Topologue plugin works with none of the plugins of §10 installed (TOPO-LINK-4)
- [x] **T-TOPO-LINK-2** the cbom link shows when a bill of materials exists, and not when it does not or the check fails (TOPO-LINK-2)

## 9. Drawing the catalog

Amends ADR031 as ADR032 says. `@gpachnanda/plugin-topologue-common` holds the pure steps and the backend does the
reading and drawing.

- **TOPO-CAT-1** MUST turn a graph of catalog entities into Topologue workspace text. Every title and description is a
  quoted string, so a quote, a newline, a brace or a tag in a name stays text. Element ids are the lower-case kind, a
  hyphen and the name, with any other character changed to a hyphen, so a Component and an API of one name do not
  collide. The same graph always gives the same text.
- **TOPO-CAT-2** MUST draw a System as a workspace of the System with its Components and Resources, the APIs they
  provide, and the relations `dependsOn`, `providesApis` and `consumesApis` between them. An entity of another
  System that one of these relates to is drawn as `external`.
- **TOPO-CAT-3** MUST draw a Domain as the Systems in it, and a connection from one System to another for each relation
  that crosses between their entities, once, with the number of relations it stands for.
- **TOPO-CAT-4** MUST add each `adr` entity that has a `decisionFor` relation to an entity in the diagram as a
  `decision` block named by its entity reference that affects that entity, and no other record.
- **TOPO-CAT-5** MUST read the catalog in pages with the caller's credentials, take at most `maxEntities` (default 300)
  entities, and when more exist say how many were left out. An entity the caller cannot read is not drawn and is not
  counted.
- **TOPO-CAT-6** MUST draw the text with `render()` of `@gpachnanda/topologue` only when that package can be loaded, as
  an optional peer dependency. When it cannot, the answer says the picture is unavailable and why, and gives the text.
  The plugin MUST NOT fail to start without it. The `topologue.library` setting names another module path for it.
- **TOPO-CAT-7** MUST not show the warnings that follow from the plugin's own choices (a decision record file that is
  not found, an element with no owner), and MUST show any other problem Topologue reports. A workspace with an error
  gives no picture and the problems.
- **TOPO-CAT-8** MUST cache a drawing by the hash of its text and `view`, hold at most 100 of them, and serve each with
  the same safe headers and sanitising as an exported picture (TOPO-FILE-3, TOPO-FILE-6).
- **TOPO-CAT-9** MUST show, on a System and a Domain, a **Catalog diagram** tab with the picture, the Picture and Text
  switch, element picking and zoom of the Architecture tab, a download of the `.topo` text, and the reason when there
  is no picture.

- [x] **T-TOPO-CAT-1** quoting, ids by kind, stable output, a hostile name stays text (TOPO-CAT-1)
- [x] **T-TOPO-CAT-2** a System with its relations and an external neighbour (TOPO-CAT-2)
- [x] **T-TOPO-CAT-3** a Domain with one connection for the relations between two Systems (TOPO-CAT-3)
- [x] **T-TOPO-CAT-4** a decision is drawn for what it decides and no other (TOPO-CAT-4)
- [x] **T-TOPO-CAT-5** paging, the cap and what is left out, and an unreadable entity (TOPO-CAT-5)
- [x] **T-TOPO-CAT-6** the picture with the package, the text without it, and a start without it (TOPO-CAT-6)
- [x] **T-TOPO-CAT-7** the expected warnings are hidden and others are shown (TOPO-CAT-7)
- [x] **T-TOPO-CAT-8** a repeat draw is served from the cache and the cache is bounded (TOPO-CAT-8)
- [x] **T-TOPO-CAT-9** the tab on a System and a Domain in the real app (TOPO-CAT-9)

## 10. With Tech Insights, search and org units

Each integration is optional (TOPO-LINK-4). The two backend ones are modules inside `@gpachnanda/plugin-topologue-backend`
that an operator adds only when they want them, and the packages they need are optional peer dependencies, so a backend
that does not add them loads none of them. They reach Topologue through its HTTP routes with a service token.

| Route                                 | Returns                                                                                         |
| ------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `GET /facts?offset&limit`             | a page of entities that name a workspace, each with its state, whether it is current, its owner |
| `GET /elements?offset&limit`          | a page of the elements of the workspaces: the entity, the picture file, path, id and label      |
| `GET /workspaces?owner=<ref>&offset…` | the list of TOPO-FILE-4, only for entities owned by one of up to 50 `owner` references          |

- **TOPO-API-1** MUST let `/facts` and `/elements` be called with a user or a service credential, and keep every other
  route for users. Any service principal may call them, and sees the entities it can read in the catalog. They MUST
  read at most five entities at once, read no source file for `/elements`, and say which entity could not be read. Every list is paginated, `limit` at most 100, and `/elements` keeps at most 500 elements of one
  workspace.
- **TOPO-API-2** MUST let `/workspaces` take up to 50 `owner` references and then list only the entities owned by one of
  them, as the catalog relation `ownedBy` says, and refuse more.
- **TOPO-INS-1** `@gpachnanda/plugin-topologue-backend/tech-insights` MUST register a fact retriever for Components,
  Systems and Domains with the facts `hasExport`, `exportState`, `exportCurrent` (true only when the source is `current`,
  never for `unknown`) and `hasOwner`, and ship a `defaults.yaml` with the checks "has an architecture export" and
  "the export is current". It MUST NOT invent a fact that the manifest does not hold, and when a later page cannot be read it MUST keep the
  facts of the pages it read and say so.
- **TOPO-SRCH-1** `@gpachnanda/plugin-topologue-backend/search` MUST index one document for each workspace (title, kind,
  owner) and one for each element (label, path), whose location opens the Architecture tab, with `?path=<path>` for an
  element, and the tab MUST then pick that element (TOPO-UI-5). Results are filtered by the catalog permission of the
  entity.
- **TOPO-ORG-1** The org-units page MUST, when the topologue backend answers, list under a unit the workspaces that the
  unit's group and its child groups own, each with its state in words and a link to its Architecture tab, and MUST show
  nothing when the answer is an error or empty. It MUST ask for at most 50 units on a page and at most 50 groups for a
  unit, put its links below the path of `app.baseUrl`, and never fail the page.

- [x] **T-TOPO-LINK-5** only a component, system or domain is listed, and no Resource is linked to an Architecture tab (TOPO-LINK-5)
- [x] **T-TOPO-API-1** a service credential is accepted on the two routes and refused on the others, and the limits hold (TOPO-API-1)
- [x] **T-TOPO-API-2** only entities owned by a named group are listed, and more than fifty groups are refused (TOPO-API-2)
- [x] **T-TOPO-INS-1** each fact has its value for each state, an unknown source is not current, and the module adds nothing else (TOPO-INS-1)
- [x] **T-TOPO-SRCH-1** a workspace and each element become documents with the right locations, and the tab picks `?path=` (TOPO-SRCH-1)
- [x] **T-TOPO-ORG-1** the list shows for a unit with workspaces, and nothing shows when the plugin is absent or fails (TOPO-ORG-1)
