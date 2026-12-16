---
'@gpachnanda/plugin-decision-records-backend': minor
'@gpachnanda/plugin-decision-records-backend-module-confluence': minor
'@gpachnanda/plugin-decision-records-common': minor
'@gpachnanda/plugin-decision-records-node': minor
---

Publishing now attaches the images a record keeps in its repository (PNG, JPEG, GIF, WebP and SVG, including
draw.io and Excalidraw exports), and draws other diagrams with any renderer a module registers. Fences such as
`puml` and `dot`, and `@startuml` blocks, are matched to their diagrams.

Each org unit can have its own Confluence space and parent page
(`decisionRecords.publishers.confluence.orgs`), inherited by the units below it, and a publish request can name the
parent page.

A diagram type can instead be handed to an installed Confluence app
(`decisionRecords.publishers.confluence.diagramMacros`).
