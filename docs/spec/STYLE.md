---
id: SPEC-STYLE
title: How spec documents are written
audience: [humans, coding-agents]
---

# How spec documents are written

> **Summary:** Every spec file uses the same layout, with requirement IDs and test IDs, so a human
> can skim it and a coding agent can follow it rule by rule.

## File layout (in this order)

1. **Front matter** (YAML):

   ```yaml
   ---
   id: SPEC-01 # stable, never reused
   title: Common library
   package: '@backstage-community/plugin-decision-records-common' # or 'n/a'
   depends_on: [SPEC-00] # read these first
   adrs: [ADR003, ADR018] # decisions this spec implements
   milestone: M1 # see SPEC-11
   req_prefix: COM # prefix for requirement IDs in this file
   ---
   ```

2. `# <id> · <title>`
3. `> **Summary:**` at most 3 sentences: what this part does and why.
4. `## At a glance`: a two-column table with these rows: Package, Owns, Used by, Must not.
5. One `##` section per area. Inside each area, use only these subsections, in this order, and skip any that are empty:

   | Subsection      | Content                                              |
   | --------------- | ---------------------------------------------------- |
   | `### Purpose`   | 1–3 sentences                                        |
   | `### Interface` | the TypeScript or YAML contract, in one fenced block |
   | `### Rules`     | numbered requirements (see below)                    |
   | `### Examples`  | an input → output table                              |
   | `### Tests`     | a checklist of test IDs that map to rule IDs         |

6. `## Done when`: the acceptance checklist for the whole file.

## Requirements

- Each rule fits on one line in the form `- **<PREFIX>-<AREA>-<n>** MUST|SHOULD|MAY <statement>.`
- Keywords follow RFC 2119:
  - **MUST**: required; a test exists for it.
  - **SHOULD**: expected; deviations go in `QUESTIONS.md`.
  - **MAY**: optional.
- IDs are stable. If a rule is removed, its ID is not reused; mark it `~~ID~~ (removed)`.
- One behaviour per rule. If you need the word "and", consider splitting the rule.
- Refer to other rules by ID (`see CAT-SCAN-4`), never by section number.

## Tests

- `- [ ] **T-<PREFIX>-<AREA>-<n>** <scenario> → <expected> (covers <rule ids>)`
- Every MUST rule is covered by at least one test ID. Tests that cover rules missed by the area lists sit in `## Additional coverage tests`, with IDs of the form `T-<PREFIX>-COV-<n>`.
- Check coverage with `node docs/spec/tools/check-ids.mjs`: it must report 0 uncovered MUST rules and 0 duplicate or undefined IDs.
- The test name in code starts with its ID: `it('T-COM-LIFE-3 resolves synonyms', …)`.

## Writing style

- Write in the imperative and present tense. Use "the parser returns", not "the parser will return".
- Keep sentences short: one idea per bullet, and paragraphs of at most 4 lines.
- Use tables only for lookups such as mappings, routes and columns. Never put rules in table cells.
- Give every code fence a language (`ts`, `yaml`, `text`, `sql`, `json`, `sh`).
- Spell out acronyms on first use in each file, and use the glossary term (SPEC-README) consistently.
- Never write "etc.", "and so on" or "similar". List the items or link to the list.
- Never write "TBD". Add an entry to `QUESTIONS.md` and link to it instead.

## Linting

- `.markdownlint.jsonc` at the repo root is enforced by `yarn lint:docs`. Run `yarn prettier:fix` before you commit.
