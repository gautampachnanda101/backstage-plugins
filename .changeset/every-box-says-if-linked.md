---
'@gpachnanda/plugin-topologue': minor
'@gpachnanda/plugin-topologue-backend': patch
'@gpachnanda/plugin-topologue-common': minor
---

Fix links that led to a missing page, and say which boxes of a picture have one.

- The Architecture page, search and Tech Insights list only components, systems and domains, the kinds that have an Architecture tab. A Resource that named a workspace used to be listed, and its link ended in "404 Page not found". `ARCHITECTURE_KINDS` is exported from the common package.
- Each box says in words, and by an underline, whether the catalog has an entity for it ("In the catalog" or "Diagram only"), and the text form says the same. One read of the catalog marks the whole picture.
- A box with no entity is explained as appearing only in the diagram, with the annotations that would link it, instead of "No catalog entity carries this path". The panel is announced to screen readers and sits above the picture.
- The overview card link reads "Open the Architecture tab (n pictures)".
- `TopologueApi.entityForPath` is replaced by `entitiesByPath`, which returns every element path of a workspace with its entity. Code that implements `TopologueApi` must change.
