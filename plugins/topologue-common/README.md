# @gpachnanda/plugin-topologue-common

The shared part of the `topologue` plugin, which shows the architecture pictures that
[Topologue](https://github.com/gautampachnanda101/topologue) draws from a `.topo` workspace. This package reads what
`topo export` wrote. It runs nothing and holds no Topologue code.

> **User guide:** how to install, set up and use this plugin is in the [user guide](https://gautampachnanda101.github.io/backstage-plugins/user-guide/architecture/), and the other plugins are listed [there](https://gautampachnanda101.github.io/backstage-plugins/user-guide/).

```ts
import {
  describeSvg,
  parseManifest,
  sanitiseSvg,
  sourceState,
} from '@gpachnanda/plugin-topologue-common';

const result = parseManifest(JSON.parse(manifestJson)); // { ok: true, manifest } or { ok: false, state }
const safe = sanitiseSvg(svgText); // safe to put in a page; keeps data-path, data-id, data-from and data-to
const words = describeSvg(svgText); // the same picture as a title, elements and connections
const state = sourceState(manifest.source, texts, sha256); // 'current' | 'out-of-date' | 'unknown'
```

- `parseManifest` accepts `topologue-manifest/1`, refuses another version as `unsupported` and anything else as
  `invalid`, and keeps only the fields it names.
- `sanitiseSvg` keeps the elements and attributes a Topologue picture uses and drops scripts, event handlers, links
  and anything that fetches from outside the document.
- `sourceState` says `unknown`, never `out-of-date`, when a source file could not be fetched. It cannot see a file that
  was added after the export, because the manifest lists only the files that existed then.

Run `topo uuid` in the workspace once, and commit the change: the plugin finds the export by that id, so moving files
does not break it. See SPEC-13 and ADR031.
