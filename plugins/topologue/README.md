# @gpachnanda/plugin-topologue

The frontend of the `topologue` plugin. It adds an **Architecture** tab to a Component, System or Domain that names a
[Topologue](https://github.com/gautampachnanda101/topologue) workspace, and shows the pictures that `topo export` wrote
for it. It needs `@gpachnanda/plugin-topologue-backend`, which finds the export and makes its pictures safe.

> **User guide:** how to install, set up and use this plugin is in the [user guide](https://gautampachnanda101.github.io/backstage-plugins/user-guide/architecture/), and the other plugins are listed [there](https://gautampachnanda101.github.io/backstage-plugins/user-guide/).

## What the tab shows

- The pictures of the export, listed by view name. `?view=<file>` chooses one.
- Each picture as a **Picture** or as **Text**: its elements and connections in words, for anyone who cannot see it.
- Whether the export still matches its source: `✔ Current`, `✖ Out of date` (a warning), or `? Cannot tell` (quiet, and
  never the warning). Each has a word and a symbol, not only a colour.
- Why there is nothing to show, with the command that fixes it: no uuid (`topo uuid`), no export (`topo export`),
  two workspaces with one uuid, an unsupported or invalid manifest, or a failed read.
- Elements you can pick with the pointer or the keyboard (Tab, then Enter or Space). The tab shows the element's path
  and a link to the catalog entity that carries the same `topologue.dev/path` in the same workspace.
  Each element says in words, before you pick it, whether the catalog has an entity for it ("In the catalog" or "Diagram only"), and a
  name that is underlined opens a catalog page. People, external systems and anything else without an entity are "Diagram only" until
  you give an entity the `topologue.dev/workspace` and `topologue.dev/path` annotations.
- Zoom by buttons, or by the mouse wheel with Ctrl held.

## Install

```ts
// packages/app/src/App.tsx (new frontend system)
import topologue from '@gpachnanda/plugin-topologue';
```

Add the plugin to the app's `features`. Name the workspace on the entity as the backend's README describes.
