---
id: adrs-adr019
title: 'ADR019: Minimal, enterprise-safe dependencies (no required external products)'
description: The plugin runs air-gapped with only Backstage, its database and the SCM; every other product is optional and removable
status: accepted
date: 2026-12-02
---

> **Decision:** No external product or service is required. Optional integrations are off by default and
> removable. Code reuses Backstage's own packages and the libraries already in Backstage's dependency tree
> before anything new. New dependencies must be permissive, free of native code and network access, and
> checked in CI. This amends ADR016's rendering approach.

## Context

Enterprise adopters often operate under constraints like these:

- Air-gapped or egress-restricted networks, with no CDNs and no SaaS.
- Approved-software lists. Every container image or service needs a security review, and some products
  (for example Kroki, draw.io export servers, Confluence) are simply not available.
- License reviews that reject copyleft or custom licenses (MPL, GPL, "see LICENSE" terms).
- Supply-chain policies: an SBOM, no install scripts, no native builds, minimal transitive dependencies.

Earlier decisions assumed some optional external services: diagram renderers (ADR016) and the Confluence
publisher (ADR008). Earlier specs also listed convenience libraries (gray-matter, p-limit, luxon,
isomorphic-dompurify, vendor SDKs). This ADR sets the policy for all of them.

## Decision

### 1. Zero required external services

- **Core functionality:** discovery, parsing, catalog entities, relations, search, metrics, authoring
  through PRs, Mermaid diagrams and repo images. It needs only Backstage, its database and the configured
  SCM, through Backstage's `integrations:` config.
- **Every other integration:** Confluence, diagram renderers, and any future publisher. Each is:
  - off by default;
  - shipped as a **separate package or module** where practical, so it can be left out of the install
    entirely;
  - shown in the UI only as "not configured", with no errors.
- **No runtime egress** other than the configured SCM hosts and the explicitly configured optional
  integrations:
  - no CDN assets
  - no remote fonts
  - no telemetry or phone-home
  - no update checks

### 2. Diagram rendering tiers (amends ADR016)

Research (Dec 2026) found well-maintained, permissively licensed JavaScript/WASM renderers for almost every
format, including the **official PlantUML build compiled to JavaScript** (`@plantuml/core`, MIT). A
rendering server is therefore the exception, not the rule.

| Tier                                              | Formats                                                                              | Library (license)                                                                                                                                                                                                                                                                                                         | External product |
| ------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| 0, always on                                      | images, `.drawio.svg/.png`, `.excalidraw.svg/.png`                                   | served from the repo                                                                                                                                                                                                                                                                                                      | none             |
| 1, bundled, lazy-loaded per format                | Mermaid, including Mermaid C4                                                        | `mermaid` (MIT)                                                                                                                                                                                                                                                                                                           | none             |
|                                                   | **PlantUML and C4-PlantUML**                                                         | `@plantuml/core` (MIT, official TeaVM build), with the PlantUML stdlib (including C4) **bundled and served by Backstage** (`PLANTUML_STDLIB_BASE` points at our static assets, never a CDN)                                                                                                                               | none             |
|                                                   | Graphviz / DOT                                                                       | `@viz-js/viz` (MIT), the same Viz.js that `@plantuml/core` uses                                                                                                                                                                                                                                                           | none             |
|                                                   | Nomnoml, WaveDrom, Vega, Vega-Lite                                                   | `nomnoml` (MIT), `wavedrom` (MIT), `vega-embed` (BSD-3) with network loading **disabled**                                                                                                                                                                                                                                 | none             |
|                                                   | raw `.excalidraw`                                                                    | `@excalidraw/utils` `exportToSvg` (MIT)                                                                                                                                                                                                                                                                                   | none             |
|                                                   | **LikeC4** (C4 architecture-as-code, `.c4`/`.likec4` files and ` ```likec4 ` fences) | `@likec4/language-services` (browser build, MIT) parses the model → `@likec4/generators` (MIT) `generateMermaid`/`generatePuml` → rendered with the Mermaid or `@plantuml/core` renderers above. The interactive `@likec4/diagram` React view is _not_ used in core, because it bundles its own React, Mantine and xyflow | none             |
| 1-experimental, on by default, flagged in the UI  | Structurizr DSL                                                                      | `structurizr-parser` (MIT) → generated C4-PlantUML → `@plantuml/core`                                                                                                                                                                                                                                                     | none             |
|                                                   | raw `.drawio`                                                                        | the draw.io viewer (Apache-2.0 `jgraph/drawio`), **vendored and self-hosted**, never loaded from diagrams.net                                                                                                                                                                                                             | none             |
| 1-license-gated, off until the adopter enables it | D2, BPMN                                                                             | `@terrastruct/d2` (MPL-2.0), `bpmn-js` (bpmn.io license with watermark), each in its own optional frontend module                                                                                                                                                                                                         | none             |
| 2, optional server                                | Ditaa, plus anything an adopter prefers to render centrally                          | a self-hosted Kroki or PlantUML server, through the optional renderer module                                                                                                                                                                                                                                              | yes, opt-in      |

**Server-side images**, used for Confluence and for clients without JavaScript:

1. Formats whose libraries run in Node are rendered on the server: Graphviz (`@viz-js/viz`, WASM), Nomnoml and Vega.
2. Every other tier-1 format uses **browser-assisted rendering**:
   - When a user who has `record.publish` views or publishes a record, the browser renders the diagram.
   - It uploads the sanitised SVG with `PUT /records/…/diagrams/:index.svg`, keyed by `sha256(type + library version + source)`.
   - The server accepts the upload only if the hash matches the diagram source it reads from git. It sanitises the SVG again, caches it, and audits who rendered it.
3. If no image exists yet, Confluence shows the source in a code block, plus a "View diagram in Backstage" link.

Templates and docs recommend Mermaid, PlantUML/C4, **LikeC4** and committed `.drawio.svg` files. All of them
work with zero external products. C4 guidance follows the [C4 model tooling list](https://c4model.com/tooling).
LikeC4's draw.io import (`parseDrawioToLikeC4`) is a future option for migrating raw `.drawio` files.

### 3. Safe SVG: one sanitiser, used in both places

- Every SVG goes through **DOMPurify**, with one shared policy module (`svgSanitizePolicy` in `common`). This covers SVG from repos, from tier-2 renderers and from in-browser Mermaid.
  - In the browser it runs on the native DOM.
  - On the server it runs on **jsdom**, the standard DOMPurify setup.
- The policy is:
  - `USE_PROFILES: { svg: true, svgFilters: true }`
  - forbid `script`, `foreignObject`, `iframe`, `embed`, `object` and every `on*` attribute
  - remove `href` and `xlink:href` values that do not start with `#`, or with `data:image/(png|jpeg|gif)`
- Defence in depth: the server also serves SVG as `image/svg+xml` with `Content-Security-Policy: sandbox` and `nosniff`, and the frontend shows repo and renderer SVG only through `<img src=blob:…>`, where scripts cannot run.

### 4. Dependency policy: reuse what Backstage already supports

An adopter who approved Backstage has already reviewed its dependency tree. Reusing that tree adds **no
new supply-chain surface**. Hand-rolling what a supported library does well would lower quality, so it
is a last resort.

**Order of preference** for any capability:

1. **Backstage packages and components.** For example: `@backstage/integration` credential providers and
   request helpers, `@backstage/ui` (accessible, built on `react-aria`), `MarkdownContent`/`CodeSnippet`
   from `@backstage/core-components`, `EntityRelationsGraph` from `@backstage/plugin-catalog-graph`, the
   backend core services (`cache`, `scheduler`, `auditor`, `urlReader`).
2. **Libraries already in Backstage's dependency tree**, used at a version range compatible with the
   Backstage release in `backstage.json`.
3. **Platform built-ins**: `fetch`, `crypto`, `Intl`, `URL`, `AbortSignal`.
4. **A new small library** with an allowed license, with a justification in the package README.
5. **In-house code**, only when nothing above fits, and covered by the 100% gate.

**Concrete choices:**

| Need                                                                                          | Use                                                                                                                       | Source                                               |
| --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| SCM credentials (GitHub App, GitLab, Bitbucket, Azure managed identity or client credentials) | `ScmIntegrations`, `DefaultGithubCredentialsProvider`, `DefaultAzureDevOpsCredentialsProvider`, `get*RequestOptions`      | `@backstage/integration`                             |
| GitHub API with rate-limit handling                                                           | `@octokit/rest` with an in-house request hook (`HostGate`: retry at most 3 times, `Retry-After`, circuit)                 | Backstage tree + in-house                            |
| GitLab, Bitbucket, Azure DevOps and Confluence REST                                           | `fetch` + the `@backstage/integration` request options                                                                    | built-in                                             |
| Concurrency and throttling                                                                    | `p-limit`, `p-throttle`                                                                                                   | Backstage tree                                       |
| Dates                                                                                         | `luxon`                                                                                                                   | Backstage tree                                       |
| YAML and frontmatter                                                                          | `remark-frontmatter` (yields a `yaml` node in the same AST) + `yaml` (core schema)                                        | unified family + Backstage tree                      |
| Validation                                                                                    | `zod`                                                                                                                     | Backstage tree                                       |
| Globs                                                                                         | `minimatch`                                                                                                               | Backstage tree                                       |
| JWT signing and verification                                                                  | Node `crypto` (the App JWT is built in this package and signed by an injected `JwtSigner`: a local key, or Vault Transit) | Backstage tree                                       |
| Markdown in the UI                                                                            | `react-markdown` + `remark-gfm` + `rehype-sanitize`, through `MarkdownContent` where its API is enough                    | Backstage tree                                       |
| Markdown AST on the server                                                                    | `unified` + `remark-parse` + `remark-gfm` (the same family as above)                                                      | Backstage tree (transitive)                          |
| HTML/SVG sanitising (browser and server)                                                      | `dompurify` (+ `jsdom` on the server) with the shared policy (§3)                                                         | Backstage tree (TechDocs) + jsdom (MIT, allowlisted) |
| Accessible UI primitives and tables                                                           | `@backstage/ui` (`react-aria`, `@tanstack/react-table`)                                                                   | Backstage                                            |
| Relations graph                                                                               | `EntityRelationsGraph` (dagre layout)                                                                                     | Backstage                                            |
| Charts                                                                                        | small SVG components, using `d3-shape` for paths where useful                                                             | Backstage tree                                       |

**License and safety rules for anything outside the Backstage tree:**

- Allowed licenses: MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC, 0BSD. A dual license is accepted if
  one option is allowed.
- No install scripts, no native addons, and no network access by the library itself.

`scripts/check-deps.mjs` enforces these rules in CI. Packages that resolve from Backstage's tree are
accepted automatically; anything new must appear in `dependency-allowlist.json` with its justification.

### 5. Packaging for "remove what you can't use"

| Package                                                                                                                     | Required?                                                            |
| --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `plugin-decision-records-common`, `-node`, `-backend`, `catalog-backend-module-decision-records`, `plugin-decision-records` | core                                                                 |
| `search-backend-module-decision-records`                                                                                    | optional (needs Backstage search, which most installs have)          |
| `plugin-decision-records-backend-module-confluence`                                                                         | optional                                                             |
| `plugin-decision-records-backend-module-diagram-renderer`                                                                   | optional; the tier-2 HTTP renderer client (Kroki or PlantUML server) |

The frontend lazy-loads the tier-1 libraries per format, and config can turn each one off
(`decisionRecords.diagrams.client.disabled: [vega, wavedrom]`).

## Consequences

- Nothing security-sensitive is hand-written. Sanitising uses DOMPurify and frontmatter uses remark-frontmatter.
  `jsdom` is the one heavyweight addition. It is allowlisted with that justification, and it loads only in the backend.
- Only Ditaa still needs a server (tier 2). PlantUML and C4 render in the browser through the official `@plantuml/core`.
  Structurizr renders through `structurizr-parser` (experimental, because the parser is young). D2 and BPMN work client-side,
  but stay behind a license gate.
- `@plantuml/core` is large (about 11 MB unpacked). It is lazy-loaded only when a record contains PlantUML, and served from
  Backstage's own static assets, which honours ADR011 and ADR019 §1.
- Confluence images for browser-only formats exist after the first browser-assisted render. Until then the page shows the
  source and a link. This is an accepted, temporary state.
- ADR016's "self-hosted renderer" becomes a tier-2 option, not a recommendation.

> **Update (2026-12-04):** `@octokit/plugin-throttling` and `@octokit/plugin-retry` are not in Backstage's dependency tree (only `@octokit/rest` 19 and `@octokit/core` 4 are), and each major version of them is tied to one `@octokit/core` major, so they could put a second Octokit into an end user's app. The GitHub provider uses an in-house hook instead.
