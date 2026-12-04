---
id: adrs-adr017
title: 'ADR017: Accessibility target WCAG 2.2 AAA, AA as the hard floor'
description: Highest practical accessibility conformance without dropping features
status: accepted
date: 2026-12-02
---

> **Decision:** Target WCAG 2.2 AAA, with AA as the hard floor, without dropping features.

## Context

The plugin is used by every engineer in an organisation, including people who
rely on screen readers, the keyboard, magnification or high contrast.
Enterprise and public-sector adopters must meet EN 301 549, Section 508 and the
EU Accessibility Act. The plugin also includes rich features that are
traditionally hard to make accessible: relations graphs, charts, diagrams,
drag-to-reparent and a multi-step wizard. None of these features is to be
dropped.

## Decision

**Conformance:**

- **WCAG 2.2 Level AA is mandatory.** A build fails on any AA violation.
- **Level AAA is the target** for every criterion that applies to an app UI.
- The only exceptions are documented ones, each with an accessible equivalent.
  For example, 3.1.5 Reading Level cannot be guaranteed for user-authored ADR
  content.

### Visual

- Text contrast is **≥ 7:1** (AAA 1.4.6), including chips, badges, placeholders
  and text on the dark header.
- Non-text UI and chart marks are ≥ 3:1 against their neighbours.
- Status is never shown by colour alone: there is always a label or icon (1.4.1).
- Light, dark and **Windows high-contrast / forced-colors** modes are supported,
  using Backstage theme tokens.
- Layouts reflow at 320 CSS px and support 200% text zoom and text-spacing
  overrides (1.4.10, 1.4.12) without loss of content.

### Keyboard and focus

- Every action is keyboard-operable, with no keyboard traps (2.1.1, 2.1.2) and
  no timing (2.2.3).
- A visible **focus indicator of at least 3 px** and ≥ 3:1 contrast
  (2.4.13 Focus Appearance, AAA). Focus is never obscured by sticky headers
  (2.4.12).
- Skip links, a logical focus order, and focus returned to its trigger when a
  dialog closes. ⌘K search is a proper modal dialog: focus trap, Esc to close,
  `aria-modal`.
- **Target size ≥ 44×44 CSS px** (2.5.5, AAA) for all interactive controls,
  including chips, tag filters and pagination.
- Drag-to-reparent in the org tree has a keyboard/menu alternative, "Move to…"
  (2.5.7).

### Semantics and screen readers

- Native HTML first: `button`, `a`, `table`, `fieldset/legend`, `label`.
- ARIA is used only where native elements fall short: the APG Tabs, Tree,
  Combobox, Dialog and Disclosure patterns.
- Live regions announce result counts, saves, publishes and scan completion.
  Each page has one `h1` and ordered headings.
- **Relations graph:** every node is a focusable button. A "View as list"
  toggle gives an equivalent structured list of relations, grouped by type.
  Arrow keys move between connected nodes.
- **Charts:** a text summary is always present, and a "Show data table"
  toggle gives an equivalent data table.
- **Diagrams (ADR016):** Mermaid and PlantUML renders get a text alternative.
  It comes from the author's alt text or caption if present; otherwise it is
  generated from the diagram source (nodes and edges), and the source itself
  can be opened. A health check flags records whose diagrams have no
  author-written alt text.
- **Rendered markdown:** the heading levels from ADR content are kept but
  re-based under the page `h1`, and links get descriptive context.
- **Confluence output (ADR015):** pages are published with alt text, real
  table headers and a proper heading structure.

### Content and help

- Plain-language labels and error messages, with errors identified in text and
  suggestions given (3.3.1, 3.3.3). Errors are prevented before PRs are opened:
  the wizard always has a review step (3.3.4, 3.3.6).
- Consistent navigation and help placement across pages (3.2.3, 3.2.6).
- Motion is minimal and respects `prefers-reduced-motion`.

### Verification (part of ADR010's 100% gate)

- **jest-axe** on every component test. An axe violation fails the test.
- **Playwright + @axe-core/playwright** on every page of the dev app, in light,
  dark and forced-colors modes, at 320 px and 1440 px widths.
- Keyboard-only end-to-end scripts for the main journeys: explore, search,
  record page, wizard, org admin, publish.
- Contrast tokens are checked in unit tests against 7:1 and 3:1.
- Manual screen-reader passes before each minor release: NVDA + Firefox,
  JAWS + Chrome, VoiceOver + Safari. An **accessibility conformance report
  (VPAT/ACR)** is published in `docs/`.

## Consequences

- Some visual density is traded for 44 px targets and 7:1 colours. The design
  tokens in `docs/design/` reflect this.
- The graph, chart and diagram features each need an accessible alternative
  view, which is extra work we accept.
- The UI uses Backstage UI (BUI) and core components where they meet these
  requirements. Where they fall short, we wrap or extend them and report the
  issue upstream.
- **Decision (visual and text):** every visual representation has an equivalent text representation, and the reverse where it helps. For example, the organisation tree draws boxes and connectors with a shape per unit type, and each unit also says its type, origin and child count in words. See CNV-A11Y-9.
