---
id: SPEC-08
title: Frontend plugin
package: '@gpachnanda/plugin-decision-records'
depends_on: [SPEC-01, SPEC-04, SPEC-07, SPEC-09]
adrs: [ADR003, ADR012, ADR013, ADR016, ADR017, ADR018, ADR026, ADR027]
milestone: M5–M6
req_prefix: FE
---

# SPEC-08 · Frontend plugin

> **Summary:** This is the new-frontend-system plugin that renders the Decisions pages (Explore, Dashboard,
> Health, Adoption, Templates and integrations, Orgs, New), the ADR and RFC entity page content, cards on
> other entities, and the authoring wizard. The mockups in `docs/design/mockups/` are the visual and
> behavioural reference. Accessibility target: WCAG 2.2 AAA.

## At a glance

|              |                                                                                                                            |
| ------------ | -------------------------------------------------------------------------------------------------------------------------- |
| Package      | `@gpachnanda/plugin-decision-records` (`frontend-plugin`)                                                                  |
| Entry points | `src/alpha.tsx` (new frontend system, primary), `src/index.ts` (legacy `createPlugin` exports)                             |
| Owns         | Pages, entity cards and contents, the `DecisionRecordsApi` client, charts, graph list view, markdown and diagram rendering |
| Must not     | Import node or backend packages, hard-code status names, use colour as the only signal, or call SCM or Confluence directly |

```text
src/
  alpha.tsx  index.ts  plugin.ts  routes.ts
  api/          DecisionRecordsApi.ts, DecisionRecordsClient.ts
  hooks/        useLifecycles.ts, useOrgTree.ts, useDecisionEntities.ts, useMetrics.ts
  components/
    layout/     DecisionsPage.tsx (tabs shell)
    explore/    ExplorePage.tsx, FacetPanel.tsx, RecordsTable.tsx, ActiveFilterChips.tsx
    record/     RecordBody.tsx, LifecycleTimeline.tsx, AboutCard.tsx, HealthCard.tsx, GitActivityCard.tsx,
                PublishingCard.tsx, RelationsView.tsx (graph + list), HistoryContent.tsx, GitActivityContent.tsx,
                ProposeChangeDialog.tsx
    diagrams/   DiagramBlock.tsx, MermaidDiagram.tsx, ServerDiagram.tsx, diagramAlt.ts
    dashboard/  DashboardPage.tsx, HealthPage.tsx, AdoptionPage.tsx, KpiTiles.tsx
    charts/     BarChart.tsx, TrendLine, DataTableToggle.tsx   (in-house SVG, accessible)
    wizard/     NewRecordWizard.tsx, steps/*.tsx, Preview.tsx
    orgs/       OrgsPage.tsx, OrgTree.tsx, OrgUnitForm.tsx, MappingRules.tsx, MoveToMenu.tsx
    integrations/ IntegrationsPage.tsx, TemplatesSection.tsx, LifecyclesSection.tsx, ScmSection.tsx, ConfluenceSection.tsx
    cards/      EntityDecisionsCard.tsx, GroupDecisionsOverviewCard.tsx
    status/     StatusBadge.tsx, categoryTokens.ts
```

## 1. Extensions (new frontend system)

### Interface

```ts
export default createFrontendPlugin({
  pluginId: 'decision-records',
  routes: { root: rootRouteRef },
  extensions: [
    decisionRecordsApi, // ApiBlueprint
    decisionsPage, // PageBlueprint  path '/decisions', title 'Decisions'
    exploreSubPage,
    dashboardSubPage,
    healthSubPage, // SubPageBlueprint  paths '', 'dashboard', 'health',
    adoptionSubPage,
    integrationsSubPage,
    orgsSubPage,
    newSubPage, // 'adoption', 'integrations', 'orgs', 'new'
    newDecisionHeaderAction, // PluginHeaderActionBlueprint ("+ New decision")
    recordBodyCard,
    recordAboutCard,
    recordHealthCard,
    recordGitCard,
    recordPublishingCard,
    recordLifecycleCard,
    // EntityCardBlueprint, filter: kind ADR|RFC
    recordRelationsContent,
    recordHistoryContent,
    recordGitActivityContent,
    // EntityContentBlueprint, filter: kind ADR|RFC
    entityDecisionsCard, // EntityCardBlueprint, filter: kind component|system|api|resource|domain
    groupDecisionsCard, // EntityCardBlueprint, filter: kind group
    decisionSearchResultItem,
    adrResultType,
    rfcResultType,
    decisionSearchFilters, // SPEC-07
  ],
});
```

### Rules

- **FE-EXT-1** MUST import blueprints from the verified sources:
  - `PageBlueprint`, `SubPageBlueprint`, `ApiBlueprint` and `PluginHeaderActionBlueprint` from `@backstage/frontend-plugin-api`
  - `EntityCardBlueprint` and `EntityContentBlueprint` from `@backstage/plugin-catalog-react/alpha`
  - the search blueprints from `@backstage/plugin-search-react/alpha`
- **FE-EXT-2** MUST lazy-load every page and card through `loader: () => import(...)`.
- **FE-EXT-3** MUST express the entity filters as filter strings (e.g. `'kind:adr,rfc'`), checked against the installed `FilterPredicate` syntax.
- **FE-EXT-4** MUST also export, from `src/index.ts`, for apps on the legacy frontend system: the plugin (`decisionRecordsLegacyPlugin`, which registers the API client), `DecisionsPage`, `EntityDecisionContent`, `EntityDecisionCard`, `EntityDecisionsCard`, `OpenProposalsHomeWidget`, `DecisionHealthHomeWidget`, `DecisionSearchResultListItem`, `DecisionSearchFacets` and the filters `isDecisionRecord` and `isDecidable`. Each component is loaded lazily (FE-EXT-2). The page is mounted at `/decisions`; it takes its section from the path (`/decisions/health`), which the cards and widgets link to, or from `?tab=`.
- **FE-EXT-5** The demo app's sidebar (`DemoNav`) MUST list the sub-pages of the Decisions page under it, read from the sub-pages the page has registered (the `pages` input of its app node), with no list of titles or paths of its own. Backstage's `SidebarItem` opens a submenu on mouse and touch only, so the Decisions item itself is the disclosure control: one row, named "Decisions", with no second row for the same thing. The Decisions page only redirects to Explore, so nothing is lost by it not being a link.
- **FE-EXT-6** The Decisions item MUST be a native `button` that the keyboard can reach and operate, with `aria-expanded` and `aria-controls`. When shown, the links follow it in the tab order. Nothing is available only on hover (WCAG 2.1.1, 4.1.2).
- **FE-EXT-8** The other items of the demo app's sidebar MUST be sorted by title, as Backstage's own `rest({ sortBy: 'title' })` does, so that a plugin added to the app does not land in the order the packages happened to be discovered. Decisions stays after Catalog.
- **FE-EXT-9** DevTools and then Settings MUST be the last two items of the sidebar, after a gap, as in Backstage's own sidebar, and not sorted in among the others.
- **FE-EXT-10** Home MUST be the first item of the demo app's sidebar when the app has a Home page, as in Backstage's own sidebar, and not sorted in among the others by its title.
- **FE-EXT-7** The list MUST be shown while the current route is the Decisions page or one of its sub-pages.

## 2. API client

### Interface

```ts
export const decisionRecordsApiRef = createApiRef<DecisionRecordsApi>({
  id: 'plugin.decision-records.api',
});
export interface DecisionRecordsApi {
  getLifecycles(kind?: DecisionKind): Promise<Lifecycle[]>;
  getTemplates(kind?: DecisionKind): Promise<TemplateDefinition[]>;
  renderTemplate(id: string, vars: Record<string, string>): Promise<string>;
  getOrgUnits(): Promise<OrgUnit[]>;
  saveOrgUnit(u: OrgUnitInput): Promise<OrgUnit>;
  deleteOrgUnit(id: string): Promise<void>;
  listRules(unitId: string): Promise<OrgRule[]>;
  addRule(unitId: string, r: OrgRuleInput): Promise<OrgRule>;
  deleteRule(unitId: string, id: string): Promise<void>;
  resolveSettings(q: {
    repo: string;
    path?: string;
    kind: DecisionKind;
  }): Promise<ResolvedSettings>;
  nextNumber(q: {
    repo: string;
    scope: string;
    kind: DecisionKind;
  }): Promise<number>;
  openPr(req: AuthoringRequest): Promise<OpenPullRequestResult[]>;
  drafts: {
    list(p: Page): Promise<Paged<Draft>>;
    get(id: string): Promise<Draft>;
    save(d: DraftInput): Promise<Draft>;
    remove(id: string): Promise<void>;
    exportPr(id: string): Promise<OpenPullRequestResult[]>;
  };
  getActivity(ref: CompoundEntityRef): Promise<RecordActivity>;
  getStatusHistory(
    ref: CompoundEntityRef,
    p?: Page,
  ): Promise<Paged<StatusObservation>>;
  getWarnings(ref: CompoundEntityRef): Promise<RecordWarning[]>;
  getDiagram(
    ref: CompoundEntityRef,
    index: number,
    format: 'svg' | 'png',
  ): Promise<Blob>;
  getAsset(ref: CompoundEntityRef, path: string): Promise<Blob>;
  publishTargets(): Promise<PublishTargets>; // GET /publish/targets
  publishStates(ref: CompoundEntityRef): Promise<PublishState[]>; // GET /records/…/publish
  publish(ref: CompoundEntityRef, target: string): Promise<PublishResult>; // POST /records/…/publish/:target
  publishMany(target: string, choice: PublishChoice): Promise<{ results: PublishResult[] }>; // POST /publish/:target
  getDashboard(q: MetricsQuery): Promise<DashboardMetrics>;
  getHealth(
    q: MetricsQuery & Page & { issue?: string },
  ): Promise<HealthMetrics>;
  getAdoption(q: MetricsQuery): Promise<AdoptionMetrics>;
  getIntegrationStatus(): Promise<IntegrationStatus>;
  triggerScan(repoKey?: string): Promise<void>;
  testIntegration(target: string): Promise<{ ok: boolean; message: string }>;
  savedSearches: {
    list(): Promise<SavedSearch[]>;
    save(s: SavedSearchInput): Promise<SavedSearch>;
    remove(id: string): Promise<void>;
  };
}
```

### Rules

- **FE-API-1** MUST make every call through `fetchApi` and `discoveryApi.getBaseUrl('decision-records')`.
- **FE-API-2** MUST fetch images (diagrams and assets) as blobs through `fetchApi`, so the auth header is sent, and show them through `URL.createObjectURL`, revoked on unmount.
- **FE-API-3** MUST throw `ResponseError.fromResponse(res)` (from `@backstage/errors`) on a non-2xx response.

### Tests

- [ ] **T-FE-API-1** each method hits the right URL with the right method and query (FE-API-1)
- [ ] **T-FE-API-2** blob URLs are revoked on unmount (FE-API-2)
- [ ] **T-FE-API-3** error mapping (FE-API-3)

## 3. Status display (ADR018)

### Rules

- **FE-STAT-1** MUST derive status colours from `statusCategory` through `categoryTokens.ts`. The tokens are AAA pairs taken from the mockups:

  | Category   | Background | Text      |
  | ---------- | ---------- | --------- |
  | open       | `#e6effc`  | `#173f86` |
  | accepted   | `#e3f4ea`  | `#0f4d2c` |
  | rejected   | `#fbe5e5`  | `#7f1414` |
  | retired    | `#eceef1`  | `#3a404c` |
  | superseded | `#fdeedd`  | `#6b3a0b` |

  In dark mode, use the theme palette equivalents, verified at 7:1.

- **FE-STAT-2** MUST render the lifecycle **label** as text in every badge. It MUST NOT show a status id or a colour alone.
- **FE-STAT-3** MUST load labels with `useLifecycles()`, cached for the session. Filters list the statuses of every lifecycle in scope, grouped by category.

### Tests

- [ ] **T-FE-STAT-1** a contrast unit test computes each token pair at ≥ 7:1 (FE-STAT-1)
- [ ] **T-FE-STAT-2** a custom lifecycle label (`Ratified by ARB`) renders in the badge (FE-STAT-2, FE-STAT-3)

## 4. Pages (mockup reference in brackets)

### Rules: shell and Explore [`Main.dc.html`]

- **FE-PAGE-1** MUST render the `/decisions` shell with `HeaderPage` and tabs: Explore, Dashboard, Attention, Health, Adoption, Engagement, Quality, Templates & integrations, Orgs. The tabs come from the sub-pages.
- **FE-DEMO-1** MUST say, on every screen with git-derived figures, where those figures come from, using `/about`: for `demo` that pull requests, approvals and review comments are sample files; for `mixed` that this is true for the repositories read from folders and that the others are read live from the source control provider; nothing for `scm`.
- **FE-USAGE-1** MUST show, on the Health tab, a "Source control API usage" panel from `GET /scm-usage`: a table with one row per host (calls, failed, retries, rate limited, circuit open or closed, rate limit remaining of limit with the reset time, last updated), which is its own text form. With no hosts it says that no calls have been made yet and why (in demo mode repositories are read from sample files, which make no calls). A host with fewer than 10% of its rate limit left, or an open circuit, is marked with text as well as colour.
- **FE-EXP-1** MUST list decision entities through `catalogApi.queryEntities` with `filter: { kind: ['ADR','RFC'], ...facetFilters }`, `fields` limited to the table columns, `limit: 25` and cursor paging.
- **FE-EXP-2** MUST compute the facet counts with `catalogApi.getEntityFacets` on the label and annotation fields (status category, org, template, tags).
- **FE-EXP-3** MUST persist the filters in the URL query string, so links are shareable and Back works.
- **FE-EXP-4** MUST render an empty state that has a "Reset filters" button. It MUST NOT link to a screen that does not exist: the link to the wizard returns when the wizard is built.
- **FE-A11Y-1** MUST show every link underlined, to a page of the app and to an outside address alike (the Source column of a table, a link in a record's text, a link to a pull request), in the colour of the text round it, so that a link is told from its text by more than colour (WCAG 1.4.1) in a light and in a dark theme. `TextLink` does this for pages and `SafeLink` for outside addresses, both with the one `LINK_STYLE`; a page does not use a bare router link or a bare `<a>` for a link in a table or a sentence. The test asserts the component's own inline style, because the test environment underlines every link by itself and so cannot tell. Links that act as tabs or navigation are not text links.
- **FE-A11Y-2** MUST give the "Show data table" button of a chart `aria-expanded` and `aria-controls` for the table it shows, and not `aria-pressed` as well, since its label already changes with its state. Where the table replaces the drawing (480 px and below, FE-VIS-6) the button MUST be hidden, since the table is always shown there.
- **FE-A11Y-3** MUST show the headings of a record's body two levels below the page's own (the top heading of the body at h3 under a panel's h2, or at the level the page asks for), never past h6, and MUST let long words and addresses in the body wrap so that the page does not scroll sideways at 320 px.
- **FE-SEC-1** MUST turn an address that comes from a record, a pull request, a check or a repository into a link only when it starts with `http://` or `https://`, case aside; any other address (`javascript:`, `data:`, a relative form) is shown as its text. The link text and the `rel="noopener noreferrer"` stay the same.
- **FE-EXP-5** MUST show, for every ADR and RFC, a **Template** column with the template the record follows (or "no template"), and a **Source** column with the repository the record lives in, linked to the file when the address is a web address (`http` or `https`; anything else is shown as text), and under it "central repository" or "service repository". A record with no repository annotation shows "unknown source". The columns read the entity (`spec.template`, `spec.location`, the `decisions.backstage.io/repo` and `backstage.io/view-url` annotations), so the list query adds those fields and nothing else.
- **FE-EXP-6** MUST show **Updated** as the last commit in git (`spec.activity.lastCommitAt`); without git activity, the record's own `date`; without either, "not recorded". It is a `time` element with the full timestamp in `datetime`. It is never just "none" ("Updated" is when the record last changed, as in `Main.dc.html`; the decision date is "Decided on" on the record page, FE-REC-7).

### Rules: dashboard, health, adoption [`Dashboard.dc.html`]

- **FE-DASH-1** MUST provide an org selector (the org tree, plus "Whole company") and a period selector (3, 6 or 12 months), stored in the URL.
- **FE-DASH-1a** MUST draw, on the "Decision records" figure, a small line of the running total by month and write the change in words beside it ("3 new in 2026-02, more than the month before"), only when there are at least two months. The line is decoration (`aria-hidden`); the sentence is its text form (CNV-A11Y-9).
- **FE-DASH-2** MUST show the six KPI tiles from SPEC-09 §3, a records-per-month `BarChart`, and a git activity grid.
- **FE-DASH-3** MUST show a Health tab with an expandable "Needs attention" list, using `Accordion`. Each issue opens a paginated list of record links.
- **FE-DASH-4** MUST show per-unit tables whose columns are sortable through buttons in the headers, with `aria-sort` set. Clicking a row drills into that unit.
- **FE-DASH-6** MUST put the org selector and any other selector of a sub-page (such as the sort of the Engagement page) in one row labelled "Filters": each is a label and a select, centred on one line, at least 44px tall, wrapping rather than overflowing on a narrow screen. The controls are built by the shared `SelectField`, so no page lays out its own.
- **FE-ATT-1** MUST show, on the Dashboard tab, a "Fix these first" section with the top ten of each kind (ADRs, RFCs, components, services) from `GET /metrics/attention` (MET-ATT-1), and a link "See all" to the Attention tab. The heading differs from the Health tab's "Needs attention", which groups problems by type and stays.
- **FE-ATT-2** MUST provide an Attention tab with the same list component, a "Rank by" selector (failing checks, weighted score, fixed rules; the default comes from the backend, ADR018), the organisation selector (FE-DASH-1), a kind selector and paging with "Show more". The rank, organisation and kind are kept in the URL.
- **FE-ATT-3** MUST implement the list once, as one component used by FE-ATT-1 and FE-ATT-2, and fetch with one client function.
- **FE-ATT-4** MUST show per row its position, a link to the record or the catalog entity, its score, and each failing check as a sentence with its action when there is one. Nothing is shown by colour alone, and the wording is what the backend sends.
- **FE-ATT-5** MUST give every list a table form with the same figures (ADR017, CNV-A11Y-9), say how many items were not ranked for want of facts (MET-ATT-6) and say that an unranked item is not a failure. A list MUST say "Nothing needs attention" only when the backend looked at some items (`considered` above 0); when it looked at none, for example before the first scan has found any records, it MUST say that none were found yet and that the first scan can take a few minutes.
- **FE-ATT-6** MUST say, on the Attention tab, how the chosen ranking works in a sentence, and that it is an indicator to read with the item and not a verdict.

### Rules: record entity page [`RecordPage.dc.html`]

- **FE-REC-1** MUST render the record body with `react-markdown` + `remark-gfm` + `rehype-sanitize` (default schema, minus `style`). Heading levels are re-based so the body starts at `h2`.
- **FE-REC-2** MUST render fenced diagrams with `DiagramBlock` (FE-DIA-\*). Relative images resolve through `getAsset`.
- **FE-REC-3** MUST render `LifecycleTimeline` from the status history and the PR timestamps. Each step is text, never colour alone.
- **FE-REC-4** MUST render `RelationsView` as `EntityRelationsGraph` (from `@backstage/plugin-catalog-graph`) with `relationPairs` including `DECISION_RELATION_PAIRS`. It has relation-category filters (decision links, catalog structure, ownership), a depth toggle (1 or 2), and a **"View as list"** toggle that shows the same relations as a grouped list of links.
- **FE-REC-5** MUST show "Propose change (PR)" only when the resolved authoring mode is not `readonly`. The dialog offers only the statuses allowed by `isAllowedTransition`.
- **FE-REC-6** MUST show a **Publish** panel on the record page (and on the Overview card, FE-REC-13) only when the user has `record.publish` for that record (`usePermission` with the record's entity ref) and at least one publisher is enabled (`GET /publish/targets`). The backend checks both again for every request. With no permission, or no enabled publisher, the panel is not on the page.
- **FE-REC-10** MUST show one button for each enabled publisher, named "Publish to <Name>", where the name is the publisher's id with a capital letter (`confluence` is "Confluence"). It MUST show, as text, where the record was last published to that publisher: the status, the version and a link to the page when there is one, or that it has not been published.
- **FE-REC-11** MUST, while a request is running, disable the button and set `aria-busy`, and MUST announce the result in an `aria-live="polite"` region in words: published (with the version), already up to date, refused (with the reason), or failed. A request that fails is shown as an error in the panel and the button works again.
- **FE-REC-12** MUST, after a result, read the state again so that the text of FE-REC-10 matches what was published.
- **FE-REC-13** MUST also show the Publish panel of FE-REC-6 and FE-REC-10 to FE-REC-12 on the Overview card of an ADR or RFC, above the record's text, because the Overview is where search and the catalog land.
- **FE-REC-7** MUST show "Decided on" from the record's own `date`; when absent, from git: the merge time of the latest merged pull request that touched the file, else the first commit. The value always names its source in brackets. A proposal shows "not decided yet"; with no date and no git evidence it shows "not recorded" and says what was checked. The git evidence (first commit, latest merged pull request, and the latest merge that had an approval with the number of such reviewed merges) is also listed as facts of its own. "Review by" comes only from the record's `review-by`; when absent the page says so.
- **FE-REC-8** MUST set a fenced code block apart from the text: padding, a border and a faint surface, all derived from the text colour so they hold in light and dark themes. The block takes focus so the keyboard can scroll it sideways, and is a region named "Code" or "Code: <language>". A `mermaid` fence is a diagram (FE-REC-2) and is not boxed as code.
- **FE-REC-9** MUST NOT ask the backend for the text of a record that it will refuse to read (BE-API-5): one whose `decisions.backstage.io/source-location` differs from its `backstage.io/managed-by-location`, which is how a record declared by hand in a catalog file looks. The record page and the Overview card say that the record is declared in the catalog and its text is not shown, as information and not as an error, and link to the file (`backstage.io/view-url`, else the source location) when that is a web address.

### Rules: wizard [`Wizard.dc.html`]

- **FE-WIZ-1** MUST walk four steps: Template, Location, Details, Review. Each step is reachable by keyboard, and `aria-current="step"` marks the current one.
- **FE-WIZ-2** MUST, on the Location step, offer central, component and both, according to `resolveSettings(...).authoring.target`. When the target is fixed, it shows only that option with the reason.
- **FE-WIZ-3** MUST generate the Details form from the template sections: required sections are required fields, and errors are shown in text with `aria-describedby`.
- **FE-WIZ-4** MUST update the live preview (file path, frontmatter, body, branch) as the user types, debounced by 150 ms.
- **FE-WIZ-5** MUST, on submit, show the PR links, and offer "Save draft" when the mode allows `db`.

### Rules: orgs [`Orgs.dc.html`]

> The organisation tree page belongs to the `org-units` plugin (ADR024), at `/organisations`. It shows the tree as a picture and as text, units from app-config as read-only, and add and delete for people with `orgUnits.manage`. The decisions plugin only reads the tree, for its organisation selectors.

- **FE-ORG-1** MUST render the org tree with the APG tree pattern: arrow keys move between nodes, Enter selects.
- **FE-ORG-2** MUST support drag-to-reparent **and** a keyboard "Move to…" menu that performs the same action (ADR017 2.5.7).
- **FE-ORG-3** MUST show units shadowed by YAML, or defined in YAML, as read-only, with the explanation.
- **FE-ORG-4** MUST let the unit form edit the name, parent, type, defaults (authoring mode and target, template, **lifecycle per kind**), Confluence space (allowlisted values only) and `allowPrivate`, plus the mapping rules.

### Rules: templates and integrations [`Integrations.dc.html`]

- **FE-INT-1** MUST list templates with a kind and source filter, and a skeleton preview.
- **FE-INT-2** MUST list lifecycles, with their statuses, categories and transitions, and provide an editor for custom lifecycles (`lifecycle.manage`).
- **FE-INT-3** MUST show the SCM and Confluence posture from `/integrations/status`: credential type, expiry, scopes, webhook state, and the checks from ADR014 and ADR015. It also provides "Scan now" and "Test connection" for admins.

### Tests

- [ ] **T-FE-PAGE-1** each page renders the mockup's key states (loaded, empty, error, loading skeleton) and passes axe (all FE-PAGE/EXP/DASH/REC/WIZ/ORG/INT rules)
- [ ] **T-FE-EXP-5** the table shows the template, the source repository (a link only for a web address) with its location, and "unknown source" and "no template" when absent (FE-EXP-5)
- [ ] **T-FE-EXP-6** Updated is the last git commit, else the record's date, else "not recorded", in a `time` element (FE-EXP-6)
- [ ] **T-FE-DEMO-1** the notice says demo data for `demo`, says which part is live for `mixed`, and is absent for `scm` and while `/about` has not answered (FE-DEMO-1)
- [ ] **T-FE-USAGE-1** the panel lists hosts with their numbers, marks a low rate limit and an open circuit in text, says why it is empty, shows a failure to load, and passes axe (FE-USAGE-1)
- [ ] **T-FE-EXP-1** facet toggles change the catalog query and the URL (FE-EXP-1 … FE-EXP-3)
- [ ] **T-FE-REC-1** markdown sanitisation strips `<script>` and `javascript:` links (FE-REC-1)
- [ ] **T-FE-REC-2** "View as list" shows every relation that the graph shows (FE-REC-4)
- [ ] **T-FE-REC-3** the propose dialog offers only allowed transitions (FE-REC-5)
- [x] **T-FE-REC-10** the Publish panel is absent without `record.publish`, and absent when no publisher is enabled, and a failed look-up shows no panel and no error (FE-REC-6)
- [x] **T-FE-REC-11** one named button for each enabled publisher, with the last state as text: not published, or status, version and a link (FE-REC-10)
- [x] **T-FE-REC-12** a press disables the button and sets `aria-busy`, and the result is announced in words for published, up to date, refused and failed; a failed request is an error and the button works again (FE-REC-11)
- [x] **T-FE-REC-13** the state is read again after a result (FE-REC-12)
- [x] **T-FE-REC-14** the client calls the three publish routes with the record's kind, namespace and name, and the target (FE-REC-6)
- [x] **T-FE-REC-15** the Overview card shows the Publish panel above the record's text to someone who may publish (FE-REC-13)
- [x] **T-FE-REC-7** the decision date falls back to the latest merged pull request, then the first commit, names its source, and says what was checked when nothing is found (FE-REC-7)
- [ ] **T-FE-REC-8** a fenced block is a focusable, named region with padding, border and surface from the text colour; inline code is not boxed; a mermaid fence is not wrapped in it (covers FE-REC-8)
- [x] **T-FE-REC-9** a record declared in the catalog is explained on the record page and the card, with a link to its file, without a call for its text (FE-REC-9)
- [ ] **T-FE-WIZ-1** keyboard-only completion of all 4 steps (FE-WIZ-1 … FE-WIZ-5)
- [ ] **T-FE-ORG-1** keyboard "Move to…" re-parents the unit (FE-ORG-2)

### Publish many records (the Publish page)

- **FE-PUB-1** MUST offer a **Publish** sub-page of Decisions, after Quality, that reads `GET /publish/targets`. With no enabled publisher it says so; when the request fails, such as for someone without `record.publish`, it says why. With several publishers the person chooses one.
- **FE-PUB-2** MUST let the person choose **whole org units** or **single records**.
- **FE-PUB-3** MUST show the org units the chosen publisher serves as nested checkboxes, and say that a ticked unit includes the units below it.
- **FE-PUB-4** MUST let records be found by text, a page of 25 at a time from the catalog (ADR011), and ticked. Ticked records are kept across searches and listed with a way to remove each. No more than 100 can be ticked, and the page says so when the limit is reached.
- **FE-PUB-5** MUST keep the publish button disabled while nothing is chosen, so it can never publish everything, and MUST ask for confirmation, naming what will be sent and where, before sending.
- **FE-PUB-6** MUST, while publishing, say so and prevent a second send, and then show the counts of published, already up to date, refused and failed in a live region and a table with each record, its result, the reason and a link to the page.

## 5. Diagrams (ADR016)

### Rules

- **FE-DIA-1** MUST pick the renderer with `rendererFor(type)` (COM-DIA-1). Each library is lazy-loaded only when a diagram of that type becomes visible (`IntersectionObserver`), with one dynamic `import()` per library. Nothing is loaded for types listed in `diagrams.client.disabled`.
- **FE-DIA-2** MUST sanitise every SVG produced in the browser with `sanitizeSvg(svg, DOMPurify(window))` (COM-SVG-\*) before inserting it.
- **FE-DIA-3** MUST load `repo` and `server` tier diagrams as images through `getDiagram`/`getAsset`. On `renderer-not-configured`, or for a disabled or license-gated type that is not enabled, it shows the highlighted source with an explanation.
- **FE-DIA-4** MUST give every diagram a text alternative: the author's alt or caption, or else a generated summary from `diagramAlt.ts` ("Flowchart with N nodes: A → B, …", from the labels). There is always a "Rendered / Source" toggle.
- **FE-DIA-5** MUST wrap each diagram in a `<figure>` with a `<figcaption>`.
- **FE-DIA-6** MUST initialise Mermaid with `securityLevel: 'strict'`, `htmlLabels: false` and `startOnLoad: false`.
- **FE-DIA-7** MUST make `@plantuml/core` work offline:
  - its JS/WASM assets and the PlantUML stdlib (including C4) are bundled as static assets of the frontend plugin;
  - `PLANTUML_STDLIB_BASE` and the theme base point at those assets;
  - no request may go to a CDN or to plantuml.com.
- **FE-DIA-8** MUST create Vega views with a loader that rejects all network and file access (data must be inline), and MUST NOT allow `href` or `url` signals.
- **FE-DIA-9** MUST render Structurizr by parsing with `structurizr-parser`, generating C4-PlantUML for each view, and rendering that with `@plantuml/core`. It MUST label the figure "Experimental renderer" and fall back to the source on a parse error.
- **FE-DIA-10** MUST load D2 and BPMN only from the separate optional frontend modules (`plugin-decision-records-diagrams-d2`, `plugin-decision-records-diagrams-bpmn`), and only when the adopter installs them.
- **FE-DIA-11** MUST, for users with `record.publish`, upload each browser-rendered SVG once per source hash with `PUT /records/…/diagrams/:index.svg` (header `X-Diagram-Hash`), so the server can publish images (BE-DIA-7).
- **FE-DIA-12** MUST draw a Mermaid diagram in the theme of the page: Mermaid's `dark` theme when the text colour of the surrounding page is light, and its `default` theme when it is dark. The plugin has no theme API of its own, so the colour is read from the figure, like every other colour here. It MUST draw the diagram again when the page changes its theme. Otherwise the lines are dark on a dark page.
- **FE-DIA-12** MUST render LikeC4 as follows:

  1. parse the model with `@likec4/language-services` (browser export). For linked `.c4` files, fetch every model file in the same directory through `getAsset`.
  2. select the requested view, or the first view;
  3. turn it into text with `@likec4/generators` (`generateMermaid` by default, `generatePuml` when `diagrams.likec4.output: plantuml`);
  4. render that text with the Mermaid or PlantUML renderer (FE-DIA-1, FE-DIA-7).

  It MUST NOT import `@likec4/diagram` in the core plugin.

### Tests

- [ ] **T-FE-DIA-1** mermaid is not imported until the block is visible (FE-DIA-1)
- [ ] **T-FE-DIA-2** a malicious mermaid label is sanitised (FE-DIA-2)
- [ ] **T-FE-DIA-3** a generated alt for a fixture flowchart (FE-DIA-4)
- [ ] **T-FE-DIA-4** a fixture of each client type loads only its own library; a disabled type loads nothing (FE-DIA-1, FE-DIA-3)
- [ ] **T-FE-DIA-5** strict Mermaid config (FE-DIA-6)
- [ ] **T-FE-DIA-6** PlantUML C4 renders with network access blocked; every stdlib request hits a local asset (FE-DIA-7)
- [ ] **T-FE-DIA-7** a Vega spec with a `data.url` is refused (FE-DIA-8)
- [ ] **T-FE-DIA-8** Structurizr: a workspace fixture renders, a bad DSL falls back to source, and the experimental label is present (FE-DIA-9)
- [ ] **T-FE-DIA-9** without the optional modules, D2 and BPMN show source plus an explanation (FE-DIA-10)
- [ ] **T-FE-DIA-10** upload happens once per hash and only with the permission (FE-DIA-11)
- [ ] **T-FE-DIA-11** a LikeC4 fixture renders a named view through Mermaid and through PlantUML; a parse error falls back to the source (FE-DIA-12)
- [ ] **T-FE-DIA-12** a diagram under light text is drawn with Mermaid's `dark` theme and under dark text with `default`, and it is drawn again with the other theme when the page changes its theme attributes (covers FE-DIA-12)

## 6. Charts

### Rules

- **FE-CHART-1** MUST implement `BarChart` and `TrendLine` as plain SVG with `role="img"` and an `aria-label` summary, with no chart library.
- **FE-CHART-2** MUST give every chart a "Show data table" toggle that renders an equivalent `<table>` with `<th scope>`.
- **FE-CHART-3** MUST make bars focusable buttons when they are interactive (month drill-down), each with an `aria-label` that states its values.
- **FE-CHART-4** MUST distinguish series by lightness as well as hue, and label them in a legend with text.

### Tests

- [x] **T-FE-CHART-1** the data table matches the series values (FE-CHART-2)
- [ ] **T-FE-CHART-2** axe passes, and keyboard focus reaches every bar (FE-CHART-1, FE-CHART-3)

### Rules: visuals for engagement, SLA, compliance, links, impact and repository insights (ADR026, ADR027)

These visuals are plain SVG too (FE-CHART-1). Each one is built from one data model that also feeds its text form, so the two cannot differ (CNV-A11Y-9). They meet WCAG 2.2 AA as the floor and AAA as the target (ADR017).

- **FE-VIS-1** MUST provide these components, each with a text form that carries the same facts: `TrendLine` (a value over time; text form is a table of the same points), `LinkGraph` for dependencies between RFCs, ADRs and kinds (linked list of "A depends on B").
- **FE-VIS-2** MUST show the text form with the visual as a figure with a caption, a one-sentence summary that states the main finding (for example "Median lead time rose from 3 to 5 days over 6 months"), and a "Show data table" or "View as list" button (`aria-pressed`). The text form is never hidden from assistive technology, and the SVG is `role="img"` with the same summary as its label (FE-CHART-1).
- **FE-VIS-3** MUST carry meaning in more than colour: every series and status has a text label, and marks differ by shape, pattern or line style as well as hue (CNV-A11Y-3). Text contrast is at least 7:1 and chart marks at least 3:1. Text and outlines take the theme's text colour. Series colours come from a fixed palette of six hues (blue, orange, green, purple, pink, teal), each at least 3:1 against both a white and a black page, so light and dark themes work; in forced-colors mode marks use system colours and keep their patterns. Charts are drawn at their natural size (no stretching to the page width), with rounded marks and no heavy outlines. Patterns are pale hairlines on the colour, and a stacked bar writes each segment's value and share above it and its name below it when they fit, so the cue does not rely on the legend.
- **FE-VIS-4** MUST let a keyboard user reach every data point of an interactive visual in a logical order (one tab stop for the chart, arrow keys between points), with a focus ring of at least 3 px, and a tooltip that is also shown on focus, stays until dismissed with Esc, and never hides the point it describes (WCAG 1.4.13). Targets are at least 44×44 CSS px (CNV-A11Y-4).
- **FE-VIS-5** MUST NOT use animation that cannot be turned off; with `prefers-reduced-motion` there is none. Nothing flashes.
- **FE-VIS-6** MUST reflow to one column at 320 CSS px and at 200% text zoom without horizontal scrolling of the page, scale text with the user's settings, and keep the visual and the table readable under the text-spacing overrides (1.4.10, 1.4.12). A chart wider than the screen is replaced by its table, not clipped.
- **FE-VIS-7** MUST announce a change of period, unit or filter, and the new result count, in the `aria-live="polite"` region (CNV-A11Y-6). Missing values read "not enough data" in text, never as zero or an empty bar.
- **FE-VIS-8** MUST give each visual a heading in the page outline, give the SVG a `title` and `desc`, mark purely decorative parts `aria-hidden`, and never rely on `title` tooltips alone.
- **FE-SUB-1** MUST show on the record page, when the record's `spec.decisionFor` is not empty, a panel "What this decision is about" with the names the record gives and a table of the repositories behind them, from MET-SUB-1 to MET-SUB-5. It MUST show nothing when `decisionFor` is empty, MUST NOT score or grade a repository, MUST list at most 10 repositories and 10 components and say how many more there are, and MUST give the table's content as text.
- **FE-BA-1** MUST show on the record page, under "What this decision is about", a section "Before and after" when the record is accepted and has a decision date (MET-BA-1), with one row for each repository behind it (at most 5, and how many more), read from `GET /metrics/repositories/<component name>`. Each row gives the repository, the weeks compared, the pull requests merged a week before and after, the median hours to merge before and after, and the sentence of MET-BA-2 as text. It MUST show the caution of MET-BA-3, say so for a repository whose figures are not available, and show nothing for a record that is not accepted or has no repository.
- **FE-TBL-1** MUST let a reader sort and search every table of figures or records on the Quality, Health, Engagement, Adoption and Dashboard tabs (not Explore, which filters on the server across all pages). Each sortable column heading holds a real button; the column carries `aria-sort`; the sort is announced in a polite live region ("Sorted by Score, descending"). A labelled search box filters the rows by the text of every column and says "N of M rows shown" in the same live region; a clear button empties it; no match is said in words. Numbers sort as numbers. When more rows can be loaded, it MUST say that sorting and searching cover only the rows loaded so far. Sorting is by keyboard and by pointer, targets are at least 44 px, and the order the server sent is kept until the reader sorts (or the table names a default sort).
- **FE-TBL-2** MUST give every table of FE-TBL-1 a fixed id and fixed column ids, read the `tables` setting from `/about` for the whole Decisions page, and apply it: sort by `defaultSort.column` (descending when asked) until the reader sorts, and leave out the columns in `hide`. The first column MUST never be hidden, a `defaultSort` naming a column that is absent or hidden MUST be ignored, and a table with no setting MUST look as it did before. Hiding a column hides it from sort, search and the table alike.
- **FE-VIS-9** MUST show, in the places the metrics specs name, these views (each with its table or list form): the engagement table and top contributors (MET-ENG), the review-SLA figures with the breaching pull requests listed (MET-SLA), the compliance figures with a to-do list of actions (MET-CMP), the link graph and list (MET-LNK), the ranked impact index with its factors (MET-IMP). Generic repository metrics are not shown under Decisions: they belong to Tech Insights (ADR027, amended). A repository appears under Decisions only through a record that names it (FE-SUB-1).
- **FE-VIS-10** MUST make every area that scrolls sideways (a table wider than its panel, a chart table, a diagram source) reachable by keyboard: it is a labelled `region` with `tabindex="0"`, so a person who cannot use a pointer can scroll it (WCAG 2.1.1, 2.1.2).
- **FE-VIS-11** MUST reflow: at a width of 320 CSS pixels a page needs no sideways scrolling, except inside a table, chart table or diagram, which scroll in their own region (WCAG 1.4.10). Side-by-side columns stack when they do not fit.

### Tests: visuals

- [x] **T-FE-VIS-1** every visual renders from a fixture with its text form, and the table or list holds exactly the values behind the marks (FE-VIS-1, FE-VIS-2)
- [x] **T-FE-VIS-2** `jest-axe` passes for every visual, in both the visual and the text-form state, including with the toggle pressed (FE-VIS-2, CNV-A11Y-8)
- [ ] **T-FE-VIS-3** series and statuses differ by label and by shape or pattern; text contrast is at least 7:1 and mark contrast at least 3:1 in light, dark and forced-colors themes (FE-VIS-3)
- [ ] **T-FE-VIS-4** keyboard reaches every point with the arrow keys, Esc dismisses a tooltip, the focus ring is at least 3 px and each target is at least 44×44 px (FE-VIS-4)
- [x] **T-FE-VIS-5** with `prefers-reduced-motion` nothing animates (FE-VIS-5)
- [ ] **T-FE-VIS-6** at 320 px width a wide chart is replaced by its table, and no content is lost at 200% zoom (FE-VIS-6; the Playwright run in SPEC-10)
- [ ] **T-FE-VIS-7** a period change is announced in the live region, and a missing value reads "not enough data" (FE-VIS-7)
- [x] **T-FE-VIS-8** every visual has a heading, an SVG `title` and `desc`, and an accessible name (FE-VIS-8)
- [x] **T-FE-REL-3** the plugin adds the Decisions tab (FE-REL-3)
- [x] **T-FE-BA-1** an accepted record with a repository shows the comparison, its sentence and the caution, with no accessibility violations (FE-BA-1)
- [x] **T-FE-BA-2** not enough history, unavailable figures, more than 5 repositories, and a record that is not accepted or has no date (FE-BA-1)
- [x] **T-FE-TBL-1** a table sorts by a column, flips on a second press, sorts numbers as numbers, sets aria-sort and announces it (FE-TBL-1)
- [x] **T-FE-TBL-2** searching filters rows, says N of M, can be cleared, and says when nothing matches (FE-TBL-1)
- [x] **T-FE-TBL-3** a table that has more rows to load says that sorting and searching cover only the loaded rows (FE-TBL-1)
- [x] **T-FE-TBL-4** every table on the Quality, Health, Engagement, Adoption and Dashboard tabs can be sorted by each column and searched (FE-TBL-1)
- [x] **T-FE-TBL-5** a setting sorts a table at first, hides columns, never hides the first column, ignores an unknown or hidden sort column, and leaves other tables alone (FE-TBL-2)
- [x] **T-FE-TBL-6** the Decisions page reads the settings and gives them to its tables (FE-TBL-2)
- [x] **T-FE-SUB-1** nothing is shown for a record with no subject (FE-SUB-1)
- [x] **T-FE-SUB-2** the subjects are named, and each repository is listed once with its components and whether it is shared (FE-SUB-1)
- [x] **T-FE-SUB-3** a component with no repository, and a subject that holds no component, are said in words (FE-SUB-1)
- [x] **T-FE-SUB-4** at most ten are listed and the rest are counted (FE-SUB-1)
- [x] **T-FE-SUB-5** a failing lookup and a domain too large to look up in full are reported (FE-SUB-1)
- [x] **T-FE-SUB-6** the record page shows the panel when the record names subjects (FE-SUB-1)
- [x] **T-FE-DASH-5** the records figure shows a line and a sentence for a rising, falling, equal and flat month, and no line for a single month (FE-DASH-1a)
- [ ] **T-FE-DASH-6** the org select and the sort select share one "Filters" row, each label centred with its select and at least 44px tall (covers FE-DASH-6)
- [ ] **T-FE-ATT-1** the Dashboard shows four lists of at most ten rows, each with its reasons, and a link to the Attention tab (FE-ATT-1, FE-ATT-4)
- [ ] **T-FE-ATT-2** the Attention tab changes the ranking, organisation and kind, keeps them in the URL, and loads more rows (FE-ATT-2)
- [ ] **T-FE-ATT-3** the Dashboard and the Attention tab render the same component and call the same client function (FE-ATT-3)
- [ ] **T-FE-ATT-4a** a list says "Nothing needs attention" only when items were looked at, and says none were found yet when none were (FE-ATT-5)
- [ ] **T-FE-ATT-4** a list has a table form with the same figures, says how many were not ranked, and passes `jest-axe` (FE-ATT-5)
- [ ] **T-FE-ATT-5** the page explains the chosen ranking and says it is an indicator (FE-ATT-6)
- [x] **T-FE-VIS-9** each view named in FE-VIS-9 appears on its page with a table or list form (FE-VIS-9)
- [x] **T-FE-VIS-10** a table, a chart table and a diagram source are each a focusable region named after what they hold (FE-VIS-10)
- [x] **T-FE-VIS-11** the Explore layout wraps its columns, and at 320 px no decision-records page is wider than the screen (FE-VIS-11)

## 7. Cards on other entities

### Rules

- **FE-REL-3** MUST offer, for every entity a decision can be about, a **Decisions** tab that lists every decision about it from any repository, the same list as the card (FE-CARD-1). The stock ADR tab reads only the folder named by `backstage.io/adr-location` in the entity's own repository and so shows fewer; the demo app switches that tab off.
- **FE-CARD-1** MUST make `EntityDecisionsCard` list the records related by `hasDecision`, grouped by status category, with a link to "New decision for this component", which pre-fills `decisionFor` in the wizard.
- **FE-CARD-2** MUST make `GroupDecisionsOverviewCard` show the unit's KPI subset (records, coverage, median days to decision, health) from `/metrics/dashboard?unit=<group>`.

## Additional coverage tests

These tests cover MUST rules that the area test lists above do not.

- [ ] **T-FE-COV-1** compile-time import test plus a snapshot of the plugin extension ids (covers FE-EXT-1)
- [ ] **T-FE-COV-2** each page and card module is not loaded until its route renders (jest module registry spy) (covers FE-EXT-2)
- [ ] **T-FE-COV-3** record cards appear for kind ADR and RFC only; decisions card appears for component, system, api, resource, domain (covers FE-EXT-3)
- [x] **T-FE-COV-4** legacy exports exist and render in a legacy test app (covers FE-EXT-4)
- [ ] **T-FE-COV-5** shell shows the six tabs and the header action (covers FE-PAGE-1)
- [ ] **T-FE-COV-6** empty result shows a reset button and no link to the wizard (covers FE-EXP-4)
- [ ] **T-FE-A11Y-1** a page link, an outside link, a Source link and a link in a record are underlined by their own style, and have no accessibility violation (FE-A11Y-1)
- [ ] **T-FE-A11Y-2** the chart toggle has `aria-expanded` and `aria-controls` and no `aria-pressed`, and is hidden where the table replaces the drawing (FE-A11Y-2)
- [ ] **T-FE-A11Y-3** body headings are demoted to start at the asked level and stop at h6, and the body wraps long words (FE-A11Y-3)
- [ ] **T-FE-SEC-1** a link is made for a web address only; `javascript:`, `data:`, scheme-relative and missing addresses are shown as plain text (FE-SEC-1)
- [ ] **T-FE-COV-7** org and period selections are reflected in the URL and restored on reload (covers FE-DASH-1)
- [ ] **T-FE-COV-8** six KPI tiles, bar chart, stacked bar and git grid render from a metrics fixture (covers FE-DASH-2)
- [ ] **T-FE-COV-9** expanding an issue loads its first page of records (covers FE-DASH-3)
- [ ] **T-FE-COV-10** header buttons toggle `aria-sort` and row click navigates to the unit (covers FE-DASH-4)
- [ ] **T-FE-COV-11** relative image resolves through `getAsset` and renders a blob URL (covers FE-REC-2)
- [ ] **T-FE-COV-12** timeline renders steps from status history with text labels (covers FE-REC-3)
- [x] **T-FE-COV-13** publish button hidden without permission; busy state and live announcement with permission (covers FE-REC-6, FE-REC-11)
- [ ] **T-FE-COV-14** non-mermaid diagram loads via `getDiagram`; renderer-missing response shows source with explanation (covers FE-DIA-3)
- [ ] **T-FE-COV-15** every diagram is a figure with figcaption (covers FE-DIA-5)
- [ ] **T-FE-COV-16** legend shows text labels and series colours differ in lightness by ≥ 20 L\* (covers FE-CHART-4)
- [ ] **T-FE-COV-17** arrow keys move focus between tree items; Enter selects (covers FE-ORG-1)
- [ ] **T-FE-COV-18** YAML or shadowed units render read-only with explanation (covers FE-ORG-3)
- [ ] **T-FE-COV-19** saving the unit form sends lifecycle per kind and only allowlisted spaces (covers FE-ORG-4)
- [ ] **T-FE-COV-20** template list filters by kind and source and shows skeleton preview (covers FE-INT-1)
- [ ] **T-FE-COV-21** lifecycle editor rejects a lifecycle without an open status (client-side validation mirrors schema) (covers FE-INT-2)
- [ ] **T-FE-COV-22** posture panel renders statuses from `/integrations/status`; scan and test buttons call the API (covers FE-INT-3)
- [ ] **T-FE-COV-23** decisions card groups related records by category and links to the pre-filled wizard (covers FE-CARD-1)
- [ ] **T-FE-COV-24** group card shows the four KPIs for the group unit (covers FE-CARD-2)
- [ ] **T-FE-COV-25** the sidebar lists the registered sub-pages of Decisions, in order, and none that are not registered (covers FE-EXT-5)
- [ ] **T-FE-COV-26** the Decisions item is a `button` named "Decisions" with `aria-expanded` and `aria-controls`, and there is no other row for it; it starts closed, the links are absent, and a click shows them in the tab order after the button (covers FE-EXT-6)
- [ ] **T-FE-COV-27** the list is already open on a route under `/decisions` and closed elsewhere (covers FE-EXT-7)
- [x] **T-FE-COV-28** the other items are listed by title however they arrive, with Decisions after Catalog (covers FE-EXT-8)
- [x] **T-FE-COV-29** DevTools and then Settings are the last two items, whatever their titles sort to (covers FE-EXT-9)
- [x] **T-FE-COV-30** Home is the first item, before Architecture and Catalog, whatever the order it arrives in, and the sidebar works without it (covers FE-EXT-10)

- [x] **T-FE-PUB-1** no publisher and a failed look-up are each explained, and a publisher can be chosen (FE-PUB-1)
- [x] **T-FE-PUB-2** ticked units are sent as `orgs`, only units of the chosen publisher are offered, nested (FE-PUB-2, FE-PUB-3)
- [x] **T-FE-PUB-3** records are searched, ticked across searches, removed, capped at 100 and sent as `records` (FE-PUB-4)
- [x] **T-FE-PUB-4** nothing chosen cannot be sent, and nothing is sent before confirmation (FE-PUB-5)
- [x] **T-FE-PUB-5** the counts and each result are shown, and a failed request is an error (FE-PUB-6)

## Done when

- [ ] Every T-FE test passes with 100% coverage, including jest-axe in every component test.
- [ ] The Playwright end-to-end tests from SPEC-10 pass against the dev app, including the forced-colors and 320 px runs.
- [ ] Screenshots of every page are attached to the PR, so a reviewer can see each page.
