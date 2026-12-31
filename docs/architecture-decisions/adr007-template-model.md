---
id: adrs-adr007
title: 'ADR007: Template model covering adr.github.io templates plus custom templates'
description: Declarative TemplateDefinition with built-ins and pluggable custom templates
status: accepted
date: 2026-12-02
---

> **Decision:** Templates are data, covering every adr.github.io template plus custom ones, and are auto-detected.

## Context

The suite must support every template listed on adr.github.io/adr-templates
(MADR, Nygard, Y-Statement, ISO/IEC/IEEE 42010) and also custom templates.

## Decision

A `TemplateDefinition` has these parts:

- `id`
- `kind`
- `skeleton` (markdown)
- `sections` (heading, aliases, `required` flag)
- `frontmatter` field definitions
- detection hints

The built-in templates are:

- MADR 4: full and minimal, each in annotated and bare variants
- Nygard
- Y-Statement: short and long
- ISO/IEC/IEEE 42010
- extended pack: Tyree–Akerman, Merson, Alexandrian, Business Case, Planguage, EdgeX, Gareth Morgan, GIG Cymru NHS Wales, Important Technical Decisions (ITD) and arc42. Together with MADR, Nygard, Tyree–Akerman, Alexandrian, Business Case and Planguage these are all eleven templates of the architecture-decision-record repository (2026-12-31). Merson, the Y-statement and ISO 42010 are also built in, and are not in that repository.
- RFC: Rust-style and generic design doc

Custom templates can be registered in four ways: in app-config, in a repo
(`.backstage/decision-templates/`), in the admin UI, or through
`templatesExtensionPoint`.

The parser detects which template a document uses by heading-match scoring, and
computes `completeness` from its required sections.

## Consequences

- Detection is heuristic. An explicit `template` in frontmatter or repo YAML
  always wins.
