# @gpachnanda/plugin-topologue-backend

The backend of the `topologue` plugin. It finds the pictures that [Topologue](https://github.com/gautampachnanda101/topologue)
exported for a catalog entity, says whether they still match their source, and serves them safely. It never runs `topo`:
it reads the files that `topo export --out` wrote and you committed, through Backstage's `UrlReaderService`, so your
integrations and `backend.reading.allow` apply and no new credential is needed.

> **User guide:** how to install, set up and use this plugin is in the [user guide](https://gautampachnanda101.github.io/backstage-plugins/user-guide/architecture/), and the other plugins are listed [there](https://gautampachnanda101.github.io/backstage-plugins/user-guide/).

```ts
// packages/backend/src/index.ts
backend.add(import('@gpachnanda/plugin-topologue-backend'));
```

## Name the workspace on the entity

Run `topo uuid` in the workspace once and commit it. Then `topo export --format backstage` puts
`topologue.dev/workspace: <uuid>` on every entity, and the plugin finds the export by that id, so moving or renaming
files does not break it.

```yaml
metadata:
  annotations:
    topologue.dev/workspace: 3f2b8c1e-5d4a-4e6b-9c7d-1a2b3c4d5e6f
    topologue.dev/location: architecture # optional: a folder or manifest.json, as a URL or a path below the source
```

Without `topologue.dev/location` it looks for `architecture/manifest.json` below `backstage.io/source-location`, and
then searches that location for a `manifest.json` with the uuid. Two matches are reported as ambiguous; the plugin never
chooses. Not every source host supports search, so name the location when yours does not.

## Configuration

```yaml
topologue:
  schedule: { frequency: { minutes: 30 }, timeout: { minutes: 10 } }
  maxManifestBytes: 2097152
  maxFileBytes: 5242880
  sourceCacheSeconds: 300
  maxEntities: 300 # entities in one catalog diagram
  # library: /path/to/module # default: the optional package @gpachnanda/topologue
```

## Catalog diagrams

The route `/entities/:namespace/:kind/:name/diagram` draws a System or a Domain of the catalog with Topologue: its
members, the relations between them and the decisions (`adr` entities with `decisionFor`). It always gives the
`.topo` text. It gives the picture when the optional package `@gpachnanda/topologue` is installed beside the backend;
that package is under the Business Source License 1.1, so its terms apply to using it. This plugin stays Apache-2.0 and
does not install it.

## What it answers

| Route                                                    | Returns                                                     |
| -------------------------------------------------------- | ----------------------------------------------------------- |
| `GET /api/topologue/workspaces?offset&limit`             | a page of entities that name a workspace, with their state  |
| `GET /api/topologue/entities/:ns/:kind/:name`            | the state, the files, and whether the export is out of date |
| `GET /api/topologue/entities/:ns/:kind/:name/files/*`    | one file the manifest lists, an SVG made safe               |
| `GET /api/topologue/entities/:ns/:kind/:name/text?file=` | the same picture as its elements and connections, in words  |

"Out of date" is worked out from the hashes of the source files in the manifest. When a source file cannot be fetched
the answer is "cannot tell", never a warning it cannot support. A file added to the workspace after the export is not
seen, because the manifest lists only the files that existed then.
