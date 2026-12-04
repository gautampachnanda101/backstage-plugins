---
id: adrs-adr016
title: 'ADR016: Render diagrams embedded in ADR and RFC markdown'
description: Support Mermaid, PlantUML, draw.io and other diagram-as-code formats securely and efficiently
status: accepted
date: 2026-12-02
---

**Amended by [ADR019](adr019-minimal-enterprise-safe-dependencies.md):** most formats, PlantUML/C4 and LikeC4 included, now render in the browser with permissive libraries. A renderer server is optional, and needed only for Ditaa or when an adopter prefers central rendering.

> **Decision:** Render Mermaid, PlantUML, draw.io and other diagrams securely, with self-hosted renderers only by default.

## Context

Architecture records routinely contain diagrams. Authors use:

- Mermaid fences;
- PlantUML (often with C4-PlantUML);
- draw.io files committed next to the markdown;
- Structurizr DSL, Graphviz, D2, Excalidraw, BPMN, and plain PNG/SVG images.

Records must render faithfully in Backstage and in Confluence without:

- leaking private diagram source to public render services;
- opening XSS holes through generated SVG;
- re-rendering on every page view.

## Decision

### Supported sources

| Format                                                                                | How it appears in markdown                                                         | Renderer                                                                                                                                                              |
| ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mermaid                                                                               | ` ```mermaid ` fence                                                               | In the browser with `mermaid` (`securityLevel: 'strict'`, `htmlLabels: false`), lazy-loaded                                                                           |
| PlantUML / C4-PlantUML                                                                | ` ```plantuml `/` ```puml ` fence, `@startuml` block, or a link to `*.puml`        | Server side, through a **self-hosted** PlantUML or Kroki endpoint                                                                                                     |
| Graphviz, D2, Structurizr, BPMN, Excalidraw, Ditaa, Nomnoml, Vega(-Lite), WaveDrom, … | ` ```<lang> ` fence, or a link to the source file                                  | Server side through self-hosted **Kroki** (if configured)                                                                                                             |
| draw.io / diagrams.net                                                                | Image link to `*.drawio.svg` / `*.drawio.png` (preferred), or a link to `*.drawio` | `.drawio.svg/.png` are served as images. Raw `.drawio` goes to a self-hosted draw.io export service, if configured, and otherwise shows a "open in diagrams.net" link |
| Excalidraw                                                                            | `*.excalidraw.svg/.png`, or `*.excalidraw` via Kroki                               | As for draw.io                                                                                                                                                        |
| PNG, JPG, SVG, GIF                                                                    | Relative image links                                                               | Served through the backend from the record's repo                                                                                                                     |

### How rendering works

- **Relative paths** (`./diagrams/flow.drawio.svg`) are resolved against the record's
  location. Files are fetched by the backend with the reader identity (ADR014)
  through `UrlReaderService`. The browser never calls the SCM directly, so
  private repos work.
- **Server-side renders are cached by content hash** (source plus renderer version),
  using the Backstage `cache` service with a DB-backed fallback. Unchanged diagrams
  are never re-rendered (ADR011).
- At scan time the parser records `spec.diagrams: [{type, source: inline|path}]`.
  This metadata powers the explorer filter "has diagrams" and a health hint, and
  costs no extra fetches.
- **Search** indexes diagram _text_: Mermaid and PlantUML labels and node names.
  It does not index rendered images.

### Security (extends ADR014 §6 and ADR015 §4)

- **No public renderers by default.** `plantuml.com`, `kroki.io` and similar
  services are refused unless an admin sets `allowPublicRenderer: true`, because
  diagram source is confidential. Renderer URLs are allowlisted in config.
- **All generated or fetched SVG is sanitised** (DOMPurify SVG profile: no
  `<script>`, `<foreignObject>`, event handlers or external `href`s). It is then
  served with `Content-Type: image/svg+xml`, `Content-Security-Policy: sandbox`
  and `X-Content-Type-Options: nosniff`.
- Mermaid runs in strict mode. Its output is sanitised in the same way before it
  is inserted into the DOM.
- **Limits**: source ≤ 256 KB, rendered output ≤ 5 MB, render timeout of 10 s,
  and at most 50 diagrams per record. Anything over a limit shows a placeholder
  plus an audit/health event.
- Only image and diagram extensions on the allowlist are proxied. Paths are
  confined to the record's repo, so `../` traversal out of the repo is rejected.

### Confluence (ADR008, ADR015)

- Diagrams are **pre-rendered by the backend to SVG (with a PNG fallback)** and
  uploaded as page attachments, which the page references with the image
  macro. No Marketplace macros are required.
- Optionally, if the space has the draw.io app and the admin enables it,
  `.drawio` files are attached as-is and shown with the draw.io macro. This is
  added to the ADR015 macro allowlist only when enabled.
- Attachments are de-duplicated by content hash, so unchanged diagrams are not
  re-uploaded.

### Authoring

The wizard (and an "insert diagram" action) offers starter snippets for Mermaid,
PlantUML/C4 and a `.drawio.svg` file placeholder, with a live preview. The
preview uses the same sanitised pipeline.

## Consequences

- To get full PlantUML, Kroki or draw.io rendering, deployers run those services
  internally. Without them, Mermaid and image formats still render, and other
  fences show highlighted source with a "renderer not configured" note.
- `.drawio.svg` is the recommended draw.io format, because it renders everywhere
  without a server.
