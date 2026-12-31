---
id: SPEC-01
title: Common library
package: '@gpachnanda/plugin-decision-records-common'
depends_on: [SPEC-00]
adrs: [ADR003, ADR007, ADR013, ADR016, ADR018]
milestone: M1
req_prefix: COM
---

# SPEC-01 · Common library

> **Summary:** The isomorphic library holds the domain model: kinds, lifecycles, relations, templates,
> the markdown parser, the repo-config schema, entity naming and permissions. Every other package
> depends on it. It is made of pure functions with no I/O.

## At a glance

|          |                                                                                                                           |
| -------- | ------------------------------------------------------------------------------------------------------------------------- |
| Package  | `@gpachnanda/plugin-decision-records-common` (`common-library`)                                                           |
| Owns     | Types, lifecycles, templates, `parseRecord`, `parseRepoConfig`, `decisionEntityName`, permissions                         |
| Used by  | Every other package, including the frontend                                                                               |
| Must not | Use Node-only APIs (`fs`, `node:crypto`), do network or disk I/O, or contain status names outside `lifecycle/builtins.ts` |

```text
src/
  kinds/        constants.ts, entityTypes.ts, schemas.ts
  lifecycle/    types.ts, schema.ts, builtins.ts, registry.ts, resolveStatus.ts
  relations/    relations.ts
  templates/    types.ts, registry.ts, renderSkeleton.ts, builtins/<id>.ts
  parser/       parseRecord.ts, frontmatter.ts, sections.ts, title.ts, number.ts, links.ts,
                diagrams.ts, detect.ts, completeness.ts, __fixtures__/
  repoConfig/   schema.ts, parseRepoConfig.ts, defaults.ts
  naming/       entityName.ts
  permissions/  permissions.ts
  svg/          sanitizePolicy.ts
  index.ts      (re-exports only)
```

## 1. Kinds and annotations

### Interface

```ts
export const DECISION_API_VERSION = 'decisions.backstage.io/v1alpha1';
export const ADR_KIND = 'ADR';
export const RFC_KIND = 'RFC';
export type DecisionKind = typeof ADR_KIND | typeof RFC_KIND;

export const ANNOTATION_SOURCE_LOCATION =
  'decisions.backstage.io/source-location'; // url:<file browse url>
export const ANNOTATION_TEMPLATE = 'decisions.backstage.io/template';
export const ANNOTATION_SCOPE = 'decisions.backstage.io/scope';
export const ANNOTATION_REPO = 'decisions.backstage.io/repo'; // repoKey
export const ANNOTATION_CONTENT_HASH = 'decisions.backstage.io/content-hash';
export const ANNOTATION_CONFLUENCE_PAGE =
  'decisions.backstage.io/confluence-page-id';
export const ANNOTATION_REPO_VISIBILITY =
  'decisions.backstage.io/repo-visibility';
export const ANNOTATION_PUBLISH_CONFLUENCE =
  'decisions.backstage.io/publish-confluence';
export const LABEL_STATUS = 'decisions.backstage.io/status';
export const LABEL_STATUS_CATEGORY = 'decisions.backstage.io/status-category';
export const LABEL_LOCATION = 'decisions.backstage.io/location';
export const LABEL_DRAFT = 'decisions.backstage.io/draft';
export const LEGACY_ADR_LOCATION = 'backstage.io/adr-location'; // plugin-adr interop, read only
```

### Rules

- **COM-KIND-1** MUST export exactly the constants above. Other packages MUST import them rather than repeat the strings.

## 2. Lifecycles and statuses (ADR018)

### Purpose

Statuses are configuration. Code, metrics and UI branch only on the five fixed **categories**.

### Interface

```ts
export const STATUS_CATEGORIES = [
  'open',
  'accepted',
  'rejected',
  'retired',
  'superseded',
] as const;
export type StatusCategory = (typeof STATUS_CATEGORIES)[number];

export interface LifecycleStatus {
  id: string; // kebab-case, unique within the lifecycle
  label: string; // display text
  category: StatusCategory;
  synonyms?: string[]; // extra prefixes, case-insensitive
  description?: string;
}
export interface Lifecycle {
  id: string; // e.g. 'adr-default', 'acme-arb'
  kind: DecisionKind;
  title: string;
  statuses: LifecycleStatus[];
  initial: string; // status id used when missing or unknown
  transitions?: Record<string, string[]>; // allowed next statuses (authoring UI only)
}
export interface ResolvedStatus {
  id: string;
  label: string;
  category: StatusCategory;
  source: 'exact' | 'synonym' | 'initial';
  matched: boolean;
}

export const lifecycleSchema: z.ZodType<Lifecycle>;
export class LifecycleRegistry {
  constructor(lifecycles?: Lifecycle[]); // default: BUILTIN_LIFECYCLES
  register(l: Lifecycle): void;
  get(id: string): Lifecycle | undefined;
  defaultFor(kind: DecisionKind): Lifecycle;
  setDefault(kind: DecisionKind, id: string): void;
  list(kind?: DecisionKind): Lifecycle[];
}
export function resolveStatus(
  lifecycle: Lifecycle,
  raw: string | undefined,
): ResolvedStatus;
export function categoryOf(
  lifecycle: Lifecycle,
  statusId: string,
): StatusCategory | undefined;
export function isAllowedTransition(
  lifecycle: Lifecycle,
  from: string,
  to: string,
): boolean;
```

### Rules

- **COM-LIFE-1** MUST reject, through `lifecycleSchema`, a lifecycle that has no `open` status, duplicate status ids, an `initial` that is not in `statuses`, or a transition that references an unknown id.
- **COM-LIFE-2** MUST make `register` throw `InputError` for an invalid lifecycle or a duplicate lifecycle id.
- **COM-LIFE-3** MUST, in `resolveStatus`, normalise the input before matching:
  - lower-case it;
  - keep only the first line;
  - strip `*`, `_` and backticks;
  - replace `[text](url)` with `text`;
  - trim surrounding punctuation.
- **COM-LIFE-4** MUST, in `resolveStatus`, try an exact match on `id` or lower-cased `label` first, and return `source: 'exact'`.
- **COM-LIFE-5** MUST, in `resolveStatus`, then try prefix matching on `id`, `label` and `synonyms`, longest prefix first, and return `source: 'synonym'`.
- **COM-LIFE-6** MUST, in `resolveStatus`, otherwise return the `initial` status with `matched: false`. It MUST NOT throw.
- **COM-LIFE-7** MUST make `isAllowedTransition` return `true` when the lifecycle defines no `transitions`.
- **COM-LIFE-8** MUST keep status names only in `lifecycle/builtins.ts`, as data.
- **COM-LIFE-9** MUST ship, besides `adr-default` and `rfc-default`, a lifecycle for each template whose own documents use status words that the default ones do not read: `gareth-morgan` (Draft, Active, Deprecated, Superseded) and `edgex` (Pending, Approved, Amended, Deprecated). The default lifecycle of each kind stays the first one of the kind, so adding these changes no record that does not use their templates.

### Built-in lifecycles (data)

| Lifecycle                          | Status id   | Category   | Synonyms                              |
| ---------------------------------- | ----------- | ---------- | ------------------------------------- |
| `adr-default` (initial `proposed`) | proposed    | open       | draft, open, in review, under review  |
|                                    | accepted    | accepted   | approved, adopted, decided            |
|                                    | rejected    | rejected   | declined                              |
|                                    | deprecated  | retired    | obsolete                              |
|                                    | superseded  | superseded | replaced                              |
| `rfc-default` (initial `draft`)    | draft       | open       | wip                                   |
|                                    | review      | open       | in review, open, proposed, discussion |
|                                    | fcp         | open       | final comment period                  |
|                                    | accepted    | accepted   | approved, merged                      |
|                                    | rejected    | rejected   | declined, postponed                   |
|                                    | withdrawn   | rejected   | abandoned, closed                     |
|                                    | implemented | retired    | done, shipped                         |
| `gareth-morgan` (initial `draft`)  | draft       | open       |                                       |
|                                    | active      | accepted   | accepted, approved                    |
|                                    | deprecated  | retired    |                                       |
|                                    | superseded  | superseded | replaced                              |
| `edgex` (initial `pending`)        | pending     | open       | proposed, draft                       |
|                                    | approved    | accepted   | accepted                              |
|                                    | amended     | accepted   |                                       |
|                                    | deprecated  | retired    |                                       |

### Examples

| Lifecycle   | Input                                   | Result                                                                |
| ----------- | --------------------------------------- | --------------------------------------------------------------------- |
| adr-default | `"**Accepted** (2024-01-01)"`           | accepted / accepted / synonym                                         |
| adr-default | `"Superseded by [ADR-0005](0005-x.md)"` | superseded / superseded / synonym                                     |
| adr-default | `"banana"`                              | proposed / open / initial, matched=false                              |
| acme-arb    | `"Approved by ARB"`                     | ratified / accepted / synonym                                         |
| acme-arb    | `"accepted"`                            | proposed / open / initial, matched=false (built-in words do not leak) |

### Tests

- [ ] **T-COM-LIFE-1** each schema violation is rejected (covers COM-LIFE-1)
- [ ] **T-COM-LIFE-2** duplicate registration throws InputError (COM-LIFE-2)
- [ ] **T-COM-LIFE-3** every row of the built-in tables resolves via id and via each synonym (COM-LIFE-4, COM-LIFE-5)
- [ ] **T-COM-LIFE-4** every row of the Examples table (COM-LIFE-3 … COM-LIFE-6)
- [ ] **T-COM-LIFE-5** `isAllowedTransition` with and without transitions (COM-LIFE-7)
- [x] **T-COM-LIFE-9** `ACTIVE`, `DEPRECATED by [0007]` and `DRAFT` are read by `gareth-morgan`, `approved`, `amended` and `pending` by `edgex`, and the default lifecycle of each kind is as before (COM-LIFE-9)
- [ ] **T-COM-LIFE-6** a grep test fails if any file other than `builtins.ts` contains a built-in status id as a string literal (COM-LIFE-8)

## 3. Entity types and schema

### Interface

```ts
export type DiagramType =
  | 'mermaid'
  | 'plantuml'
  | 'c4plantuml'
  | 'graphviz'
  | 'd2'
  | 'structurizr'
  | 'bpmn'
  | 'excalidraw'
  | 'ditaa'
  | 'nomnoml'
  | 'vega'
  | 'vegalite'
  | 'wavedrom'
  | 'drawio'
  | 'image';
export interface DiagramRef {
  type: DiagramType;
  source: 'inline' | 'path';
  path?: string; // when source = 'path'; relative to the record file
  alt?: string; // author alt text or caption
  labels?: string[]; // ≤200 extracted labels, for search and a11y
}
export interface DecisionRecordSpec {
  number?: number;
  status: string; // status id within `lifecycle`
  statusCategory: StatusCategory;
  lifecycle: string; // lifecycle id
  owner?: string;
  org?: string; // entity refs
  date?: string;
  reviewBy?: string;
  deciders?: string[];
  consulted?: string[];
  informed?: string[];
  supersedes?: string[];
  supersededBy?: string[];
  relatesTo?: string[];
  decisionFor?: string[];
  implementsRfc?: string;
  template: string; // template id or 'unknown'
  completeness: number; // 0..1, two decimals
  diagrams: DiagramRef[];
  scope: string; // 'default' when no scope matched
  location: 'central' | 'service';
  mirrors?: string[];
  lifecycleState?: 'draft'; // DB drafts only (ADR004)
}
export interface DecisionRecordEntity extends Entity {
  apiVersion: typeof DECISION_API_VERSION;
  kind: DecisionKind;
  spec: DecisionRecordSpec;
}
export function isDecisionRecordEntity(e: Entity): e is DecisionRecordEntity;
export const adrEntitySchema: JSONSchema7; // draft-07
export const rfcEntitySchema: JSONSchema7;
```

### Rules

- **COM-ENT-1** MUST require `status`, `statusCategory`, `lifecycle`, `template`, `completeness`, `diagrams`, `scope` and `location` in the JSON schemas.
- **COM-ENT-2** MUST type `status` as a plain string in the schema. Lifecycle membership is checked by the processor (CAT-PROC-3).
- **COM-ENT-3** MUST restrict `statusCategory` to `STATUS_CATEGORIES`.
- **COM-ENT-4** MUST make the schemas usable with `entityKindSchemaValidator` from `@backstage/catalog-model`.

### Tests

- [ ] **T-COM-ENT-1** a valid ADR and a valid RFC pass, and each missing required field fails (COM-ENT-1)
- [ ] **T-COM-ENT-2** a custom status string passes the schema, and a bad category fails (COM-ENT-2, COM-ENT-3)
- [ ] **T-COM-ENT-3** the `isDecisionRecordEntity` guard (COM-ENT-4)

## 4. Relations

### Interface

```ts
export const RELATION_DECISION_FOR = 'decisionFor';
export const RELATION_HAS_DECISION = 'hasDecision';
export const RELATION_SUPERSEDES = 'supersedes';
export const RELATION_SUPERSEDED_BY = 'supersededBy';
export const RELATION_RELATES_TO = 'relatesTo'; // symmetric
export const RELATION_IMPLEMENTS = 'implements';
export const RELATION_IMPLEMENTED_BY = 'implementedBy';
export const RELATION_PART_OF_ORG = 'partOfOrg';
export const RELATION_HAS_RECORD = 'hasRecord';
export const DECISION_RELATION_PAIRS: ReadonlyArray<[string, string]>; // for catalog-graph
```

### Rules

- **COM-REL-1** MUST use the standard `RELATION_OWNED_BY` and `RELATION_OWNER_OF` from `@backstage/catalog-model` for ownership.
- **COM-REL-2** MUST list every pair, including `['relatesTo','relatesTo']`, in `DECISION_RELATION_PAIRS`.

## 5. Templates (ADR007)

### Interface

```ts
export interface TemplateSection {
  heading: string;
  aliases?: string[];
  required: boolean;
  level?: 1 | 2 | 3;
}
export interface TemplateDefinition {
  id: string;
  kind: DecisionKind;
  title: string;
  description: string;
  source: 'builtin' | 'extended' | 'custom';
  sections: TemplateSection[];
  frontmatter?: { field: string; required: boolean; description?: string }[];
  phrases?: string[]; // only for phrase-detected templates (Y-statements)
  skeleton: string; // markdown with {{title}} {{date}} {{status}} {{owner}} {{number}}
  statusFrom: 'frontmatter' | 'section' | 'either';
  defaultLifecycle?: string;
  defaultType?: string; // the record type when frontmatter has none (ADR022)
  rules?: TemplateRule[]; // checks this template adds (§14)
  disabledRules?: string[]; // base check codes that do not apply to this template
  naming?: { directory?: string; pattern?: string }; // §15; defaults docs/adr | docs/rfcs and '{number:4}-{slug}.md'
}
export class TemplateRegistry {
  constructor(templates?: TemplateDefinition[]); // default: BUILTIN_TEMPLATES
  register(t: TemplateDefinition): void;
  get(id: string): TemplateDefinition | undefined;
  list(filter?: { kind?: DecisionKind }): TemplateDefinition[];
}
export function renderSkeleton(
  t: TemplateDefinition,
  vars: Record<string, string>,
): string;
```

### Rules

- **COM-TPL-1** MUST make `register` throw `InputError` for a duplicate id or an invalid definition (zod).
- **COM-TPL-2** MUST make `renderSkeleton` logic-less: replace `{{name}}` with the value, or with `''` when unknown. No other syntax is allowed.
- **COM-TPL-3** MUST ship the built-ins listed below as data files, with the upstream attribution comment (MADR 4.0.0, Nygard, Rust RFC).
- **COM-TPL-5** MUST validate `naming`, `rules`, `disabledRules` and `defaultType` with zod; rule codes in one template are unique.
- **COM-TPL-4** MUST make every built-in skeleton, once each placeholder paragraph is filled with ≥ 20 characters, parse back to its own template id with completeness 1.0.
- **COM-TPL-10** MAY name a lifecycle in `defaultLifecycle`, and MUST do so only where the template’s own documents need status words of their own (`edgex`, `gareth-morgan`). A registry MUST let the lifecycle of a template be changed for that registry alone, with `setDefaultLifecycle`: the built-in definition and every other registry stay as they were.
- **COM-TPL-9** MUST ship a template for every template in the architecture-decision-record/architecture-decision-record repository (its `locales/en-001/templates` folder, 11 of them: MADR, Nygard, Tyree and Akerman, Alexandrian, business case, Planguage, arc42, EdgeX, Gareth Morgan, GIG Cymru NHS Wales and Important Technical Decisions). A template names the sections of the original and its own guidance text, never the original text. The repository holds one example record for each template that is not an original one, in `examples/decision-formats`, and each is found to be that template and is complete.
- **COM-TPL-7** MUST ship, besides `rfc-rust` and `rfc-design-doc`, an `rfc-rust-legacy` template (the layout rust-lang/rfcs used before 2018) and a generic `rfc-proposal` template (the shared shape of free-form proposals such as Kotlin KEEPs, which have no official template), so that detection (COM-PARSE-12) finds these layouts instead of leaving them `unknown`. A document that fits none of the RFC templates stays `unknown`.

### Built-in templates (data)

Legend: `(R)` marks a required section; square brackets list aliases.

| id                    | kind | source   | Sections                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --------------------- | ---- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `madr-4-full`         | ADR  | builtin  | Context and Problem Statement (R) [Context], Decision Drivers, Considered Options (R), Decision Outcome (R), Consequences, Confirmation, Pros and Cons of the Options, More Information. Frontmatter: status, date, decision-makers, consulted, informed                                                                                                                                                                                        |
| `madr-4-full-bare`    | ADR  | builtin  | same as `madr-4-full`, without guidance text                                                                                                                                                                                                                                                                                                                                                                                                    |
| `madr-4-minimal`      | ADR  | builtin  | Context and Problem Statement (R), Considered Options (R), Decision Outcome (R), Consequences                                                                                                                                                                                                                                                                                                                                                   |
| `madr-4-minimal-bare` | ADR  | builtin  | same as `madr-4-minimal`, without guidance text                                                                                                                                                                                                                                                                                                                                                                                                 |
| `nygard`              | ADR  | builtin  | Status (R), Context (R), Decision (R), Consequences (R) (`statusFrom: section`)                                                                                                                                                                                                                                                                                                                                                                 |
| `y-statement-short`   | ADR  | builtin  | phrases: "In the context of", "facing", "we decided for", "to achieve", "accepting"                                                                                                                                                                                                                                                                                                                                                             |
| `y-statement-long`    | ADR  | builtin  | the short phrases plus "because"                                                                                                                                                                                                                                                                                                                                                                                                                |
| `iso-42010`           | ADR  | builtin  | Concerns (R), Owning stakeholder, Options (R), Decision (R), Rationale (R), Forces, Constraints, Assumptions, Consequences                                                                                                                                                                                                                                                                                                                      |
| `tyree-akerman`       | ADR  | extended | Issue (R), Decision (R), Status (R), Group, Assumptions, Constraints, Positions (R), Argument (R), Implications, Related decisions, Related requirements, Related artifacts, Related principles, Notes                                                                                                                                                                                                                                          |
| `merson`              | ADR  | extended | Status (R), Context (R), Decision (R), Rationale (R), Consequences (R)                                                                                                                                                                                                                                                                                                                                                                          |
| `alexandrian`         | ADR  | extended | Prologue, Discussion (R), Solution (R), Consequences (R)                                                                                                                                                                                                                                                                                                                                                                                        |
| `business-case`       | ADR  | extended | Status (R), Evaluation criteria, Candidates (R), Research, Analysis (R), Recommendation (R) [Decision]                                                                                                                                                                                                                                                                                                                                          |
| `planguage`           | ADR  | extended | Tag, Gist (R), Requirement (R), Rationale (R), Priority, Stakeholders, Status (R), Owner, Author, Revision, Date, Assumptions, Risks, Defined                                                                                                                                                                                                                                                                                                   |
| `edgex`               | ADR  | extended | Submitters, Change Log, Referenced Use Case(s) (R), Context (R), Proposed Design (R), Considerations, Decision (R), Other Related ADRs (`statusFrom: frontmatter`)                                                                                                                                                                                                                                                                              |
| `gareth-morgan`       | ADR  | extended | Status (R), Context (R), Decided Approach (R), Consequences (R), Governance, Options Analysis (`statusFrom: either`)                                                                                                                                                                                                                                                                                                                            |
| `gig-cymru`           | ADR  | extended | Summary (R), Drivers (R), Options (R), Options Analysis, Recommendation (R), Consequences (level 3), Confirmation (level 3), More Information (`statusFrom: either`)                                                                                                                                                                                                                                                                            |
| `itd`                 | ADR  | extended | The Problem (R), Options Considered (R), Rationale (R), Notes (`statusFrom: frontmatter`)                                                                                                                                                                                                                                                                                                                                                       |
| `arc42`               | ADR  | extended | the eleven arc42 sections; Introduction and Goals (R), Context and Scope (R), Solution Strategy (R), Architectural Decisions (R), the rest optional; section numbers are ignored when headings are compared (COM-PARSE-38)                                                                                                                                                                                                                      |
| `rfc-rust`            | RFC  | builtin  | Summary (R), Motivation (R), Guide-level explanation (R), Reference-level explanation, Drawbacks (R), Rationale and alternatives (R), Prior art, Unresolved questions, Future possibilities                                                                                                                                                                                                                                                     |
| `rfc-design-doc`      | RFC  | builtin  | Goals (R), Non-goals, Design (R), Alternatives considered (R), Security and privacy, Rollout                                                                                                                                                                                                                                                                                                                                                    |
| `rfc-rust-legacy`     | RFC  | builtin  | Summary (R), Motivation (R), Detailed design (R), Drawbacks (R), Alternatives (R), Unresolved questions (the Rust RFC layout before 2018)                                                                                                                                                                                                                                                                                                       |
| `rfc-proposal`        | RFC  | builtin  | Summary (R) [Abstract, Synopsis, Introduction, Overview], Motivation (R) [Background, Problem, Use cases, Use cases / motivation, Motivation / use cases], Proposal (R) [The proposal, Proposed solution, Description, Design, Technical details], Alternatives [Alternatives considered, Discarded ideas], Open questions [Unresolved questions]. A free-form layout shared by documents such as Kotlin KEEPs, which have no official template |

### Tests

- [ ] **T-COM-TPL-1** duplicate and invalid registration throw (COM-TPL-1)
- [ ] **T-COM-TPL-2** `renderSkeleton` replaces known vars, blanks unknown ones, and ignores `{{#if}}`-like text (COM-TPL-2)
- [ ] **T-COM-TPL-3** `list({kind:'RFC'})` returns 4 built-ins and `list({kind:'ADR'})` returns 18 (COM-TPL-3)
- [ ] **T-COM-TPL-4** a generated round-trip test per built-in (COM-TPL-4)
- [x] **T-COM-TPL-8** `Use cases`, `Use cases / motivation` and `Motivation / use cases` are read as the motivation, and `Proposed solution` as the proposal, of `rfc-proposal` (COM-TPL-7)
- [x] **T-COM-TPL-10** only `edgex` and `gareth-morgan` name a lifecycle, it exists for the same kind, and `setDefaultLifecycle` changes one registry and not the built-in or another registry (COM-TPL-10)
- [x] **T-COM-TPL-9** every example in `examples/decision-formats` is found to be its template, complete and without a layout warning, and the five templates are listed (COM-TPL-9)
- [ ] **T-COM-TPL-7** RFCs laid out like the Rust template before 2018, like the current Rust template and like a free-form proposal are detected as `rfc-rust-legacy`, `rfc-rust` and `rfc-proposal`, and a document that matches none of them stays `unknown` (COM-TPL-7, COM-PARSE-12)

## 6. Repo config (`.backstage/decisions.yaml`)

### Interface

```ts
export const repoConfigSchema = z
  .object({
    version: z.literal(1).default(1),
    records: z
      .array(
        z.object({
          id: z
            .string()
            .regex(/^[a-z0-9][a-z0-9-]{0,40}$/)
            .optional(),
          kind: z.enum(['ADR', 'RFC']),
          path: z.string().min(1).max(200),
          template: z.string().optional(),
          lifecycle: z.string().optional(),
          numbering: z
            .enum(['sequential', 'date', 'none'])
            .default('sequential'),
          numberingScope: z
            .enum(['directory', 'scope', 'repo'])
            .default('scope'),
          org: z.string().optional(),
          owner: z.string().optional(),
          decisionFor: z.array(z.string()).max(50).optional(),
          tags: z.array(z.string()).max(30).optional(),
        }),
      )
      .max(100)
      .optional(),
    authoring: z
      .object({
        mode: z.enum(['readonly', 'pr', 'db']).optional(),
        target: z.enum(['central', 'component', 'ask']).optional(),
      })
      .optional(),
    location: z.enum(['central', 'service']).optional(),
    org: z.string().optional(),
    owner: z.string().optional(),
    tags: z.array(z.string()).max(30).optional(),
    publish: z
      .object({
        confluence: z
          .object({
            enabled: z.boolean().optional(),
            space: z.string().optional(),
            parentPageId: z.string().optional(),
            mode: z.enum(['auto', 'manual']).optional(),
          })
          .optional(),
      })
      .optional(),
  })
  .strict();
export type RepoConfig = z.infer<typeof repoConfigSchema>;
export function parseRepoConfig(yamlText: string): {
  config?: RepoConfig;
  errors: string[];
};
export const REPO_CONFIG_PATHS = [
  '.backstage/decisions.yaml',
  '.backstage/decisions.yml',
  'decisions.yaml',
];
export const DEFAULT_SCOPES: { kind: DecisionKind; path: string }[];
export function isRecordFile(path: string): boolean;
```

### Rules

- **COM-CFG-1** MUST parse YAML with the `yaml` core schema and `maxAliasCount: 50`, and MUST reject custom tags.
- **COM-CFG-2** MUST return error `REPO_CONFIG_TOO_LARGE` for input larger than 64 KB.
- **COM-CFG-3** MUST reject any `path` that contains `..` or starts with `/`.
- **COM-CFG-4** MUST reject unknown keys (`strict`).
- **COM-CFG-5** MUST define `DEFAULT_SCOPES` as:
  - ADR: `docs/adr`, `doc/adr`, `docs/decisions`, `docs/architecture/decisions`, `adr`, `decisions`
  - RFC: `rfcs`, `docs/rfcs`, `rfc`
- **COM-CFG-6** MUST make `isRecordFile` accept `*.md` and reject `README.md`, `index.md` and a repository's template (case-insensitive): `template.md`, or `template.md` after an optional record word and number, such as `adr-template.md`, `adr000-template.md` and `0000-template.md`. A record whose name only ends in `template`, such as `use-template.md`, is accepted.
- **COM-CFG-7** MUST make `location` default to `central` when two or more scopes name different orgs, and to `service` otherwise.

### Tests

- [ ] **T-COM-CFG-1** a full valid config parses (all rules)
- [ ] **T-COM-CFG-2** a YAML alias bomb and a custom tag produce errors (COM-CFG-1)
- [ ] **T-COM-CFG-3** 65 KB input produces `REPO_CONFIG_TOO_LARGE` (COM-CFG-2)
- [ ] **T-COM-CFG-4** a `../x` path and a `/x` path produce errors (COM-CFG-3)
- [ ] **T-COM-CFG-5** an unknown key produces an error (COM-CFG-4)
- [ ] **T-COM-CFG-6** `isRecordFile` truth table (COM-CFG-6)
- [ ] **T-COM-CFG-7** location defaulting (COM-CFG-7)

## 7. Parser (`parseRecord`)

### Interface

```ts
export interface ParseInput {
  content: string;
  path: string;
  kind: DecisionKind;
  lifecycle: Lifecycle; // already resolved by the caller
  templateHint?: string;
  registry: TemplateRegistry;
}
export interface ParsedRecord {
  kind: DecisionKind;
  title: string;
  number?: number;
  status: ResolvedStatus;
  statusSource: 'frontmatter' | 'section' | 'default';
  frontmatter: Record<string, unknown>;
  template: string;
  templateConfidence: number;
  completeness: number;
  sections: { heading: string; level: number; text: string }[];
  links: {
    supersedes: string[];
    supersededBy: string[];
    relatesTo: string[];
    decisionFor: string[];
    implementsRfc?: string;
  };
  diagrams: DiagramRef[];
  tags: string[];
  date?: string;
  reviewBy?: string;
  owner?: string;
  org?: string;
  id?: string;
  canonical?: string;
  deciders: string[];
  consulted: string[];
  informed: string[];
  bodyText: string;
  warnings: ParseWarning[];
}
export type ParseWarningCode =
  | 'RECORD_TOO_LARGE'
  | 'NO_TITLE'
  | 'NO_STATUS'
  | 'UNKNOWN_STATUS'
  | 'NO_NUMBER'
  | 'BAD_FRONTMATTER'
  | 'UNKNOWN_TEMPLATE'
  | 'KIND_MISMATCH'
  | 'MISSING_REQUIRED_SECTION'
  | 'BAD_LINK'
  | 'DIAGRAM_NO_ALT'
  | 'TOO_MANY_DIAGRAMS';
export interface ParseWarning {
  code: ParseWarningCode;
  message: string;
  line?: number;
}
export function parseRecord(input: ParseInput): ParsedRecord; // pure; never throws on content
```

### Rules: general

- **COM-PARSE-1** MUST NOT throw for any content problem. Problems become warnings.
- **COM-PARSE-2** MUST return warning `RECORD_TOO_LARGE` and an otherwise empty record for content larger than 1 MB.
- **COM-PARSE-3** MUST walk the markdown AST once (`unified` + `remark-parse` + `remark-gfm` + `remark-frontmatter`). No regex runs over the whole body.

### Rules: frontmatter

- **COM-PARSE-4** MUST read frontmatter in the same unified pass with `remark-frontmatter` (`yaml` node), parsed by `yaml` with the core schema. Invalid YAML adds `BAD_FRONTMATTER`, and parsing continues with `{}`. MUST NOT use `gray-matter`.
- **COM-PARSE-5** MUST accept both kebab-case and camelCase for these keys:

  - `review-by`, `decision-makers` (alias `deciders`), `superseded-by`, `relates-to`, `decision-for`, `implements-rfc`
  - `title`, `status`, `date`, `number`, `id`, `canonical`, `template`, `owner`, `org`, `tags`, `consulted`, `informed`, `supersedes`,
    `crypto` (the cryptographic algorithms the record chose, a list; SPEC-12)

  Keys not in this list are kept but not interpreted.

### Rules: title and number

- **COM-PARSE-6** MUST take the title from the first of these that exists:

  1. frontmatter `title`
  2. the first H1
  3. the humanised filename: strip the leading number and the extension, turn `-` and `_` into spaces, and capitalise the first letter

  Then strip any `ADR-0042:` or `RFC 12 -` prefix. If neither of the first two sources exists, add `NO_TITLE`.

- **COM-PARSE-7** MUST take the number from the first of these that exists:

  1. frontmatter `number`
  2. the filename: the `{number}` of the template's `naming.pattern` when the name matches it, otherwise `^(\d{1,6})[-_]`
  3. the title, matching `\b(ADR|RFC)[-\s]?(\d{1,6})\b` (case-insensitive)

  If none exists, add `NO_NUMBER`, unless numbering is `none` or the name matched a pattern that has no `{number}`. When the template has a pattern and the name does not match it, add `NAME_MISMATCH`.

### Rules: status

- **COM-PARSE-8** MUST take the raw status from the first of these that exists:

  1. frontmatter `status`
  2. the first line of the section headed `Status`
  3. a `Status: …` line in the first 20 lines

  Then resolve it with `resolveStatus(input.lifecycle, raw)`.

- **COM-PARSE-9** MUST use the lifecycle's `initial` status, with `statusSource: 'default'` and warning `NO_STATUS`, when there is no raw status.
- **COM-PARSE-10** MUST add `UNKNOWN_STATUS` when raw status text exists but `matched` is false.
- **COM-PARSE-11** MUST extract the link targets in the status text into `links.supersededBy` when the resolved category is `superseded`.

### Rules: template and completeness

- **COM-PARSE-12** MUST choose the template from the first of these that applies:
  1. frontmatter `template`, if it is a registered id (confidence 1)
  2. `templateHint`, if it is a registered id (confidence 1). The scan gives it the template that the scope or the org unit names. It does not give it the app-wide default (`decisionRecords.defaults.templates`): that default still supplies the settings that follow from a template, such as the lifecycle, but a record is scored only against a template that its scope or org unit names, that it names itself, or that detection finds. So a record laid out like another template is scored against that one, and one that no template fits is `unknown` (COM-PARSE-15)
  3. the best detection score among templates of the same kind (COM-PARSE-13)
- **COM-PARSE-13** MUST compute the detection score as `matchedSections/totalSections × 0.7 + matchedRequired/requiredCount × 0.3`.
  - A heading matches when, normalised as in COM-PARSE-38, it equals the section heading or one of its aliases, also normalised.
  - Phrase templates instead score the fraction of their `phrases` found anywhere in the body.
- **COM-PARSE-38** MUST normalise a heading before it is compared with a section name: lower-case it, trim it, remove an emoji or a section number in front of it (in either order) and remove a trailing `:`. A section number is digits followed by `.` or `)` (`1.`, `2)`), or dotted digits with or without a last `.` (`2.1.`, `3.2.1`), then a space. Digits that are not followed by `.` or `)` are part of the name (`2024 plan`).
- **COM-PARSE-39** MUST use that comparison everywhere a heading is matched by name: template detection (COM-PARSE-13), completeness (COM-PARSE-16), the `Status` section (COM-PARSE-8), the link sections (COM-PARSE-19) and the check that an H1 is only a section name.
- **COM-PARSE-14** MUST break detection ties first by the number of required sections matched, then by registry order.
- **COM-PARSE-15** MUST set the template to `unknown` and add `UNKNOWN_TEMPLATE` when the best score is below 0.5.
- **COM-PARSE-40** MUST, when the template is `unknown`, score the templates of the other kind in the same way (COM-PARSE-13). When the best of them scores 0.5 or more, add a `KIND_MISMATCH` warning whose message names the kind the record is filed as and the template and kind it fits. The template stays `unknown`, the completeness stays as COM-PARSE-17 gives it, and the kind of the record does not change: only the warning says it may be filed under the wrong kind.
- **COM-PARSE-16** MUST compute completeness as required sections present with ≥ 20 non-whitespace characters, divided by the required count, rounded to 2 decimals. Add one `MISSING_REQUIRED_SECTION` warning per missing section.
- **COM-PARSE-17** MUST compute completeness for an `unknown` template as `1` if the record has at least 2 headings with text, and `0.5` otherwise.

### Rules: links

- **COM-PARSE-18** MUST accept these link values:
  - full entity refs
  - shorthand such as `ADR-0005` or `RFC-12`, kept literally
  - relative `.md` paths, stored as `path:<repo-relative path>`
- **COM-PARSE-19** MUST collect body links to `.md` files from the `Status` section and from the sections `Related`, `Links` and `More Information`. A link goes into `supersedes` when its text or the status mentions "supersede", and into `relatesTo` otherwise.
- **COM-PARSE-20** MUST validate refs with `parseEntityRef`. An invalid ref produces `BAD_LINK` and is dropped.

### Rules: diagrams (ADR016)

- **COM-PARSE-21** MUST map code-fence languages to diagram types:

  | Fence language            | Type                                                                 |
  | ------------------------- | -------------------------------------------------------------------- |
  | `mermaid`                 | mermaid                                                              |
  | `plantuml`, `puml`, `uml` | plantuml (c4plantuml if the source contains `!include <C4` or `C4_`) |
  | `dot`, `graphviz`         | graphviz                                                             |
  | `d2`                      | d2                                                                   |
  | `structurizr`             | structurizr                                                          |
  | `bpmn`                    | bpmn                                                                 |
  | `excalidraw`              | excalidraw                                                           |
  | `ditaa`                   | ditaa                                                                |
  | `nomnoml`                 | nomnoml                                                              |
  | `vega`                    | vega                                                                 |
  | `vegalite`, `vega-lite`   | vegalite                                                             |
  | `wavedrom`                | wavedrom                                                             |

- **COM-PARSE-22** MUST treat a paragraph or HTML block that starts with `@startuml` as plantuml.
- **COM-PARSE-23** MUST map image and link targets to types by suffix:
  - `.drawio.svg`, `.drawio.png`, `.drawio` → drawio
  - `.excalidraw`, `.excalidraw.svg`, `.excalidraw.png` → excalidraw
  - `.puml`, `.plantuml` → plantuml (source `path`)
  - `.svg`, `.png`, `.jpg`, `.jpeg`, `.gif`, `.webp` → image
- **COM-PARSE-23a** MUST map links to `*.c4` and `*.likec4` files, and ` ```likec4 ` fences, to type `likec4`. A fence or file MAY name a view with a `view=<id>` fence attribute, or with a link fragment `#<viewId>`.
- **COM-PARSE-24** MUST take `alt` from the image alt text, or else from a following paragraph that starts with `Figure:` or `*Figure`. If neither exists, add `DIAGRAM_NO_ALT`.
- **COM-PARSE-25** MUST extract at most 200 deduplicated `labels`:
  - Mermaid: text in `[]`, `()`, `{}` and `|edge|`, plus participant names.
  - PlantUML: quoted strings and identifiers after `participant`, `actor`, `component`, `Container(`, `Person(` and `System(`.
- **COM-PARSE-26** MUST keep at most 50 diagrams, and add `TOO_MANY_DIAGRAMS` when there are more.

### Rules: text

- **COM-PARSE-27** MUST build `bodyText` from all text nodes, excluding code (but including diagram labels), with whitespace collapsed and a 100 KB cap.
- **COM-PARSE-28** MUST give a publisher every diagram with its source: `diagramSources(markdown)` returns `{ ref, source? }` in document order (`source` for inline diagrams only), and `diagramTypeOfFence(lang, source)` names the diagram type of a fenced block, or nothing for ordinary code.

### Examples

| Input (abridged)                                                         | Key outputs                                                                        |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| `docs/adr/0042-adopt-kafka.md`, MADR frontmatter `status: accepted`      | number 42, status accepted/accepted, template `madr-4-full`                        |
| adr-tools file with `## Status\nSuperseded by [5. Use X](0005-use-x.md)` | template `nygard`, category superseded, supersededBy `path:docs/adr/0005-use-x.md` |
| no frontmatter, no H1, file `use-postgres.md`                            | title "Use postgres", `NO_TITLE`, `NO_NUMBER`, `NO_STATUS`                         |
| a ` ```plantuml ` fence with `!include <C4/C4_Container>`                | diagram type `c4plantuml`, labels extracted                                        |

### Tests (fixtures in `src/parser/__fixtures__/`)

- [ ] **T-COM-PARSE-1** a fixture per built-in template: detected id, status and completeness (COM-PARSE-12 … COM-PARSE-16)
- [ ] **T-COM-PARSE-2** MADR 2.x and 3.x fixtures in the plugin-adr style parse with the correct status (COM-PARSE-4, COM-PARSE-8)
- [ ] **T-COM-PARSE-3** adr-tools superseded fixture (COM-PARSE-11)
- [ ] **T-COM-PARSE-4** log4brains frontmatter fixture (COM-PARSE-5)
- [ ] **T-COM-PARSE-5** broken YAML, no frontmatter, unknown status, no title (COM-PARSE-4, COM-PARSE-6, COM-PARSE-9, COM-PARSE-10)
- [ ] **T-COM-PARSE-6** all three number sources and numbering `none` (COM-PARSE-7)
- [ ] **T-COM-PARSE-7** a custom lifecycle record resolves to a custom status (COM-PARSE-8)
- [ ] **T-COM-PARSE-8** each fence language and suffix, with and without alt; 51 diagrams (COM-PARSE-21 … COM-PARSE-26)
- [ ] **T-COM-PARSE-9** valid, invalid, shorthand and relative links (COM-PARSE-18 … COM-PARSE-20)
- [ ] **T-COM-PARSE-10** 1 MB + 1 byte input (COM-PARSE-2)
- [ ] **T-COM-PARSE-11** `bodyText` excludes code but includes diagram labels (COM-PARSE-27)
- [ ] **T-COM-PARSE-12** an unknown template produces fallback completeness (COM-PARSE-15, COM-PARSE-17)

## 8. Entity naming

### Interface

```ts
export function decisionEntityName(p: {
  repoSlug: string;
  scopeId: string;
  kind: DecisionKind;
  number?: number;
  fileStem: string;
  id?: string;
  hash: (s: string) => string; // injected sha256 hex
}): string;
```

### Rules

- **COM-NAME-1** MUST use `slug(id)` when a frontmatter `id` is given.
- **COM-NAME-2** MUST otherwise use `slug(repoSlug + '-' + (scopeId === 'default' ? '' : scopeId + '-') + kind + '-' + (number ? pad4(number) : fileStem))`.
- **COM-NAME-3** MUST implement `slug` as: lower-case, replace every run of `[^a-z0-9]` with `-`, then trim `-` from both ends.
- **COM-NAME-4** MUST, when the name is longer than 63 characters, return `name.slice(0,54).replace(/-+$/,'') + '-' + hash(name).slice(0,8)`.
- **COM-NAME-5** MUST always return a string that matches `^[a-z0-9]([-_.]?[a-z0-9])*$`.

### Examples

| Input                                                 | Output                                   |
| ----------------------------------------------------- | ---------------------------------------- |
| repo `architecture`, scope `fintech-payments`, ADR 42 | `architecture-fintech-payments-adr-0042` |
| repo `payments-api`, scope `default`, ADR 8           | `payments-api-adr-0008`                  |
| `id: fintech/payments/adr-0043`                       | `fintech-payments-adr-0043`              |

### Tests

- [ ] **T-COM-NAME-1** the Examples table (COM-NAME-1 … COM-NAME-3)
- [ ] **T-COM-NAME-2** a 200-character input is hashed deterministically (COM-NAME-4)
- [ ] **T-COM-NAME-3** Unicode and emoji input still matches the regex (COM-NAME-5)

## 9. Permissions

### Interface

| Name                               | Attributes             | Resource type    |
| ---------------------------------- | ---------------------- | ---------------- |
| `decisionRecords.record.create`    | `{ action: 'create' }` | none             |
| `decisionRecords.record.update`    | `{ action: 'update' }` | `catalog-entity` |
| `decisionRecords.record.publish`   | none                   | `catalog-entity` |
| `decisionRecords.draft.read`       | `{ action: 'read' }`   | none             |
| `decisionRecords.template.manage`  | none                   | none             |
| `decisionRecords.lifecycle.manage` | none                   | none             |
| `decisionRecords.org.manage`       | none                   | none             |
| `decisionRecords.metrics.read`     | `{ action: 'read' }`   | none             |
| `decisionRecords.admin`            | none                   | none             |

### Rules

- **COM-PERM-1** MUST create each permission with `createPermission` from `@backstage/plugin-permission-common`.
- **COM-PERM-2** MUST export all of them as `decisionRecordsPermissions`.

## 10. SVG sanitising policy (ADR019 §3)

### Interface

```ts
import type { DOMPurify } from 'dompurify';
export const SVG_SANITIZE_CONFIG: Readonly<DOMPurify.Config>; // shared by browser and server
export function sanitizeSvg(
  svg: string,
  purify: DOMPurify.DOMPurify,
): { svg: string; removed: number };
```

### Rules

- **COM-SVG-1** MUST define one shared config:
  - `USE_PROFILES: { svg: true, svgFilters: true }`
  - `FORBID_TAGS: ['script','foreignObject','iframe','embed','object']`
  - forbid every `on*` attribute
- **COM-SVG-2** MUST remove `href` and `xlink:href` values that do not start with `#` or `data:image/(png|jpeg|gif)`, using a DOMPurify `uponSanitizeAttribute` hook.
- **COM-SVG-3** MUST accept the DOMPurify instance as a parameter, so `common` stays isomorphic. The browser passes `DOMPurify(window)`, and the server passes `DOMPurify(new JSDOM('').window)`.

### Tests

- [ ] **T-COM-SVG-1** an XSS SVG corpus (script tag, `onload`, `foreignObject`, `javascript:` href, external `xlink:href`) comes out clean, with `removed > 0`, using jsdom in Jest (COM-SVG-1 … COM-SVG-3)
- [ ] **T-COM-SVG-2** a benign Mermaid-style SVG is unchanged (COM-SVG-1)

## 11. Diagram renderer catalogue (ADR019 §2)

### Interface

```ts
export type RenderTier =
  | 'repo'
  | 'client'
  | 'client-experimental'
  | 'client-license-gated'
  | 'server';
export interface DiagramRendererInfo {
  type: DiagramType;
  tier: RenderTier;
  library?: string; // npm package that renders it in the browser
  license?: string;
  nodeCapable: boolean; // the library also renders in Node (server images without a browser)
}
export const DIAGRAM_RENDERERS: ReadonlyArray<DiagramRendererInfo>; // data, not logic (CNV-VOC-1)
export function rendererFor(type: DiagramType): DiagramRendererInfo;
```

### Rules

- **COM-DIA-1** MUST encode ADR019 §2 exactly as data:

  | Type                                          | Tier                 | Library                                                                   | Node-capable        |
  | --------------------------------------------- | -------------------- | ------------------------------------------------------------------------- | ------------------- |
  | image, drawio (svg/png), excalidraw (svg/png) | repo                 | none                                                                      | yes                 |
  | mermaid                                       | client               | mermaid                                                                   | no                  |
  | plantuml, c4plantuml                          | client               | @plantuml/core                                                            | no (Q-3)            |
  | graphviz                                      | client               | @viz-js/viz                                                               | yes                 |
  | nomnoml                                       | client               | nomnoml                                                                   | yes                 |
  | vega, vegalite                                | client               | vega-embed                                                                | yes                 |
  | wavedrom                                      | client               | wavedrom                                                                  | no                  |
  | excalidraw (raw)                              | client               | @excalidraw/utils                                                         | no                  |
  | likec4                                        | client               | @likec4/language-services + @likec4/generators → mermaid / @plantuml/core | parse yes, image no |
  | structurizr                                   | client-experimental  | structurizr-parser → @plantuml/core                                       | no                  |
  | drawio (raw)                                  | client-experimental  | vendored draw.io viewer (Q-4)                                             | no                  |
  | d2                                            | client-license-gated | @terrastruct/d2                                                           | yes                 |
  | bpmn                                          | client-license-gated | bpmn-js                                                                   | no                  |
  | ditaa                                         | server               | none                                                                      | n/a                 |

### Tests

- [ ] **T-COM-DIA-1** every `DiagramType` has exactly one entry, and the snapshot matches the table (COM-DIA-1)

## 12. Finding catalogue (ADR018, CNV-VOC-1)

A finding is a warning the parser raises, identified by a code such as `NO_STATUS`. The catalogue says how each code is described to people. The interface never shows a code.

### Interface

```ts
export interface FindingDefinition {
  code: string;
  label: string;
  explanation: string;
  fix: string;
}
export const DEFAULT_FINDINGS: Readonly<
  Record<string, { label: string; explanation: string; fix: string }>
>;
export const findingsConfigSchema: z.ZodType<
  Record<string, { label?: string; explanation?: string; fix?: string }>
>;
export class FindingCatalogue {
  constructor(
    overrides?: Record<
      string,
      Partial<{ label: string; explanation: string; fix: string }>
    >,
  );
  get(code: string): FindingDefinition;
  all(): FindingDefinition[];
  fallback(): { label: string; explanation: string; fix: string };
}
```

### Rules

- **COM-FIND-1** MUST ship a default label, explanation and fix for every `ParseWarningCode`.
- **COM-FIND-2** MUST let configuration (`decisionRecords.findings`) change any field of any code, and add codes of its own. A new code that omits a field takes the generic text for it.
- **COM-FIND-3** MUST describe a code nobody described with the generic text ("Other problem"), never with the code itself.
- **COM-FIND-4** MUST validate configuration with `findingsConfigSchema`: codes are `UPPER_SNAKE_CASE`, label ≤ 80 characters, explanation and fix ≤ 500, and no other keys.

### Tests

- [x] **T-COM-FIND-1** every parser warning code has a default (COM-FIND-1)
- [x] **T-COM-FIND-2** configuration renames a finding, changes one field, adds a code (COM-FIND-2)
- [x] **T-COM-FIND-3** an unknown code gets the generic text (COM-FIND-3)
- [x] **T-COM-FIND-4** a new code with only a label gets generic text for the rest (COM-FIND-2)
- [x] **T-COM-FIND-5** the schema accepts and rejects the right shapes (COM-FIND-4)

## 13. Registries from configuration (ADR018, CNV-VOC-1)

### Interface

```ts
export function registriesFromConfig(config: {
  lifecycles?: unknown[];
  templates?: unknown[];
  defaults?: {
    lifecycles?: Partial<Record<DecisionKind, string>>;
    templates?: Partial<Record<DecisionKind, string>>;
  };
}): {
  lifecycles: LifecycleRegistry;
  templates: TemplateRegistry;
  defaultTemplates: Partial<Record<DecisionKind, string>>;
};
```

### Rules

- **COM-REG-1** MUST start from the built-in lifecycles and templates, and add those in `decisionRecords.lifecycles` and `decisionRecords.templates`. A configured template without a `source` is `custom`.
- **COM-REG-2** MUST apply `defaults.lifecycles` through `setDefault`, and require every `defaults.templates` id to exist and to be a template of that kind.
- **COM-REG-3** MUST throw on any invalid or duplicate entry, so a bad configuration stops startup. Every backend plugin that reads lifecycles or templates (the catalog module and the backend) MUST build them this way, so they agree.
- **COM-REG-6** MUST apply `defaults.templateLifecycles` (a template id to a lifecycle id), for templates of either kind, through `applyTemplateLifecycles`, which the catalog module, the backend and the search module all use. It MUST throw when the template or the lifecycle is not registered, or when their kinds differ (COM-REG-3). It is optional: without it each template keeps the lifecycle it brings, or the default of its kind.

### Tests

- [x] **T-COM-REG-1** built-ins only (COM-REG-1)
- [x] **T-COM-REG-2** configured lifecycles and templates are added (COM-REG-1)
- [x] **T-COM-REG-3** a configured default lifecycle (COM-REG-2)
- [x] **T-COM-REG-4** invalid, duplicate and unknown-default entries are rejected (COM-REG-3)
- [x] **T-COM-REG-6** a configured lifecycle replaces the one a template brings, for ADR and RFC templates, and an unknown template, an unknown lifecycle and a lifecycle of the other kind are refused (COM-REG-6)
- [x] **T-COM-REG-5** a default template must exist and match the kind (COM-REG-2)

## 14. Rules, types and layers (ADR022)

### Interface

```ts
export type TemplateRule =
  | { code: string; check: 'frontmatter-required'; field: string }
  | {
      code: string;
      check: 'frontmatter-matches';
      field: string;
      pattern: string;
    }
  | { code: string; check: 'section-min-items'; section: string; min: number }
  | { code: string; check: 'section-matches'; section: string; pattern: string }
  | { code: string; check: 'title-max-length'; max: number };
// evaluateRule(rule, ctx) is internal to the parser
export const rulesConfigSchema; // decisionRecords.rules
export function resolveRules(
  policy: RulesConfig | undefined,
  record: { kind; type?; template? },
): { disabled: Set<string>; rules: TemplateRule[] };
// ParseInput.policy?: RulesConfig; ParsedRecord.type?: string
```

```yaml
decisionRecords:
  rules:
    disabled: [DIAGRAM_NO_ALT] # all records
    custom: [] # all records
    kinds: { ADR: { disabled: [], custom: [] }, RFC: {} }
    types:
      security:
        {
          kind: ADR,
          label: Security,
          custom:
            [{ code: SEC_OWNER, check: frontmatter-required, field: owner }],
        }
      process: { kind: RFC }
```

### Rules

- **COM-RULE-1** MUST report a failed rule as a warning with the rule's code and a message that names the field or section.
- **COM-RULE-2** MUST bound patterns: at most 200 characters, valid, no repeated repeated-group, and run over at most 5000 characters.
- **COM-RULE-3** MUST count `section-min-items` as the list items directly in the section, and match a section by its heading, ignoring case.
- **COM-POL-1** MUST combine the layers in the order all records, kind, type, template. A more specific layer's rule replaces the rule with the same code, and its `disabled` removes earlier rules with those codes. Defining a rule switches its code back on.
- **COM-POL-2** MUST ignore a type whose `kind` is not the record's kind.
- **COM-POL-3** MUST take a record's `type` from the frontmatter (lower-cased) or the template's `defaultType`, and add `UNKNOWN_TYPE` when types are configured for its kind and it is not one of them.
- **COM-POL-4** MUST NOT report a code that is disabled for the record, whether a base check or a rule.

### Tests

- [x] **T-COM-RULE-1**, **T-COM-RULE-2**, **T-COM-RULE-3**, **T-COM-RULE-4**, **T-COM-RULE-5**, **T-COM-RULE-6**, **T-COM-RULE-7** each check kind, validation, and the bounded text (COM-RULE-1, COM-RULE-2, COM-RULE-3)
- [x] **T-COM-POL-1**, **T-COM-POL-2**, **T-COM-POL-3**, **T-COM-POL-4** layering, other kinds and types, switching a check on and off, validation (COM-POL-1, COM-POL-2)
- [x] **T-COM-PARSE-34**, **T-COM-PARSE-35**, **T-COM-PARSE-36**, **T-COM-PARSE-37** template rules, disabled checks, types and `defaultType` (COM-POL-3, COM-POL-4, COM-TPL-5)
- [x] **T-COM-PARSE-40** an ADR with the layout of an RFC template, and an RFC with the layout of an ADR template, stay `unknown` and carry a `KIND_MISMATCH` warning that names the template; a record that fits a template of its own kind, and one that fits none, carry no such warning (COM-PARSE-40)
- [x] **T-COM-PARSE-38** a heading is compared in lower case, trimmed, without a trailing colon and without an emoji or a section number in front, and digits that belong to the name stay (COM-PARSE-38)
- [x] **T-COM-PARSE-39** numbered and emoji headings are matched in template detection, completeness, the Status section, the link sections and the H1 check (COM-PARSE-39)
- [x] **T-COM-PARSE-16** each inline diagram comes with its source, in document order (COM-PARSE-28)
- [x] **T-COM-PARSE-17** a fence is named by its language and source (COM-PARSE-28)

## 15. File-name patterns (ADR022)

### Interface

```ts
export const DEFAULT_FILE_PATTERN = '{number:4}-{slug}.md';
export function validateFilePattern(pattern: string): string | undefined;
export function formatFileName(
  pattern: string,
  parts: { number?: number; slug?: string; date?: string },
): string;
export function matchFileName(
  pattern: string,
  fileName: string,
): { number?: number; slug?: string; date?: string } | undefined;
```

### Rules

- **COM-FILE-1** MUST accept `{number}`, `{number:N}` (N from 1 to 6, the minimum number of digits), `{slug}` and `{date}` (`YYYY-MM-DD`), each at most once, ending in `.md`, with no folder and a separator between placeholders.
- **COM-FILE-2** MUST require a number or a date in the pattern.
- **COM-FILE-3** MUST treat all other text in the pattern as literal, and match case-sensitively.

### Tests

- [x] **T-COM-FILE-1**, **T-COM-FILE-2**, **T-COM-FILE-3**, **T-COM-FILE-4** format, match, mismatch and validation (COM-FILE-1, COM-FILE-2, COM-FILE-3)

## Additional coverage tests

These tests cover MUST rules that the area test lists above do not.

- [ ] **T-COM-COV-1** constants snapshot; a lint rule (no-restricted-syntax) fails if another package redeclares an annotation string (covers COM-KIND-1)
- [ ] **T-COM-COV-2** `DEFAULT_SCOPES` equals the documented list exactly (covers COM-CFG-5)
- [ ] **T-COM-COV-3** fuzz 500 random byte strings through `parseRecord` → never throws (covers COM-PARSE-1)
- [ ] **T-COM-COV-4** a spy on `unified().parse` is called exactly once per `parseRecord` call (covers COM-PARSE-3)
- [ ] **T-COM-COV-5** processor fixtures use `RELATION_OWNED_BY`/`RELATION_OWNER_OF` imported from catalog-model (covers COM-REL-1)
- [ ] **T-COM-COV-6** `DECISION_RELATION_PAIRS` contains every exported relation constant exactly once (covers COM-REL-2)
- [ ] **T-COM-COV-7** each permission object has the documented name, attributes and resource type (covers COM-PERM-1)
- [ ] **T-COM-COV-8** `decisionRecordsPermissions` has length 9 and no duplicates (covers COM-PERM-2)

## Done when

- [ ] Every T-COM test above exists and passes, with 100% coverage of the package.
- [ ] `yarn build:api-reports` produces a report with no warnings.
- [ ] The package README documents lifecycles, templates, repo config and naming, with one example each.
