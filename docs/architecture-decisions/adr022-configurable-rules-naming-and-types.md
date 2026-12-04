---
id: adrs-adr022
title: 'ADR022: Rules, finding text, file naming and record types are configuration'
description: Checks on records are declarative data, layered by all records, kind, type and template; finding text and file-name conventions are data too
status: accepted
date: 2026-12-04
---

> **Decision:** Checks on records, the text of their findings, file-name conventions and record types are configuration. Rules are declarative YAML, and they apply in layers: all records, then the kind, the type, and the template. Code knows the check kinds, not the rules.

## Context

ADR018 made lifecycles data. The same argument applies to what makes a record "healthy". A first implementation hard-coded finding labels in the interface, and the parser's file-number rule (`^\d+[-_]`) and the authoring folder (`docs/adr`) assumed one convention. Organisations name files `ADR-007-SOME_ADR.md`, keep RFCs in another folder, and want their own checks, such as "an owner is required" or "at least two considered options".

## Options considered

1. **Declarative checks in configuration** (chosen). Safe on any repository, and changing a rule needs no deploy.
2. **Built-in checks only.** No custom checks.
3. **Rules as plugin code.** Most powerful, but a rule change needs a deploy and runs code on repository content.

## Decision

- **Layers.** A record's checks are the base checks, plus those of its kind (`rules.kinds`), its type (`rules.types`), and its template (`rules`, `disabledRules`). A more specific layer wins for a code: its rule replaces the earlier one, and defining a rule switches a check back on. `disabled` lists codes that are not reported.
- **Check kinds.** `frontmatter-required`, `frontmatter-matches`, `section-min-items`, `section-matches`, `title-max-length`. Patterns are bounded in length, checked for nested repeats, and run over bounded text.
- **Types.** A type is a record category such as `security` or `process`. Its ids are configured per kind, a record sets it in its frontmatter (`type:`), and a template can give a default.
- **Naming.** A template may set `naming: { directory, pattern }`, for example `ADR-{number:3}-{slug}.md`. The parser reads the number with the pattern, the wizard writes files with it, and a file that does not match is reported as `NAME_MISMATCH`.
- **Finding text.** Every code, built in or from a rule, has a label, an explanation and a fix. Configuration sets or changes them (`decisionRecords.findings`), and the interface never shows a code.

## Consequences

- The spec's vocabulary rule (CNV-VOC-1) lists finding text, rules, types and naming.
- Health weights per code remain in SPEC-09; a custom rule takes the default weight until one is configured.
- A template with a pattern that has no number (for example `{date}-{slug}.md`) is not asked for a number.
- Rules cannot run code. A check that is not one of the five kinds needs a new kind in the common package.
