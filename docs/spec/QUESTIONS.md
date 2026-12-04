---
id: SPEC-QUESTIONS
title: Open questions
audience: [humans, coding-agents]
---

# Open questions

> **Summary:** This is where ambiguities and spec/library conflicts are logged. Agents add entries here
> instead of guessing. A human resolves each one and updates the spec and the ADR.

## How to add a question

```markdown
### Q-<n> · <short title>

- Raised by: <agent/human>, task <M?-T?>, date
- Context: <rule IDs, file, what you observed (e.g. installed .d.ts differs)>
- Options: A) … B) …
- Blocks: <task IDs>
- Resolution: (filled by a human) …
```

## Open

### Q-1 · Catalog entity-change events for auto-publish

- Raised by: spec author, 2026-12-02, task M7-T5
- Context: BE-PUB-3 polls every 10 minutes and compares `content-hash`. If the installed catalog backend
  publishes entity-change events, subscribing to them would be cheaper.
- Options:
  - A) keep polling (simple, works everywhere)
  - B) subscribe when the events exist, and fall back to polling otherwise
- Blocks: none (A is the default)
- Resolution:

### Q-2 · GitLab signed webhooks

- Raised by: spec author, 2026-12-02, task M3-T12
- Context: SCM-GL-3 prefers a signature header when the GitLab version supports it. The header name and
  algorithm must be confirmed against the target GitLab version's documentation.
- Options:
  - A) token only
  - B) signature when the header is present, token otherwise
- Blocks: none (B, falling back to A)
- Resolution:

### Q-3 · Can `@plantuml/core` render in Node?

- Raised by: spec author, 2026-12-02, task M5-T4 / M7-T3
- Context: COM-DIA-1 marks PlantUML as not Node-capable, so Confluence images rely on browser-assisted upload (BE-DIA-7). If the TeaVM build's `renderToString` works headlessly in Node, perhaps with jsdom, the server could render PlantUML directly.
- Options:
  - A) keep browser-assisted rendering only
  - B) add a Node render path after a spike shows it works offline
- Blocks: none (A is the default)
- Resolution:

### Q-4 · Vendoring the draw.io viewer for raw `.drawio`

- Raised by: spec author, 2026-12-02, task M5-T4
- Context: the draw.io viewer (`jgraph/drawio`, Apache-2.0) is not published on npm. Vendoring it means adding a pinned copy under `plugins/decision-records/vendor/drawio-viewer/` with its license and an update script. An alternative is LikeC4's `parseDrawioToLikeC4`, which converts draw.io to LikeC4 and then renders through Mermaid.
- Options:
  - A) vendor the viewer
  - B) LikeC4 conversion (structure only, styling lost)
  - C) source plus a link only
- Blocks: raw `.drawio` support only
- Resolution:

### Q-5 · Maturity of `structurizr-parser`

- Raised by: spec author, 2026-12-02, task M5-T4
- Context: v0.4 (Feb 2026). DSL coverage is unknown. The experimental label (FE-DIA-9) shields users from failures.
- Options:
  - A) ship as experimental
  - B) render Structurizr only through tier 2 until the parser reaches 1.0
- Blocks: none (A is the default)
- Resolution:
