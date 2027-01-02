# @gpachnanda/plugin-decision-records

## 0.8.0

### Minor Changes

- c90ca8f: A new Publish page under Decisions publishes many records at once: whole org units, or records picked by hand.
- c2f1e45: The Overview card of an ADR or RFC now has the Publish panel, above the record's text, so publishing no longer means finding the Decision tab first.

## 0.7.0

### Minor Changes

- aad6533: A record page has a Publish panel, with one button for each publisher that is switched on (such as "Publish to Confluence"). It shows for a reader with the `record.publish` permission, says where the record was last published, and reports the result in words. Adds `@backstage/plugin-permission-react` and `@backstage/plugin-permission-common` as dependencies.

### Patch Changes

- Updated dependencies [f48e1a8]
  - @gpachnanda/plugin-decision-records-common@0.4.2

## 0.6.7

### Patch Changes

- 333203b: Point each package's page on npm at the user guide: a link at the top of the readme.
- Updated dependencies [333203b]
  - @gpachnanda/plugin-decision-records-common@0.4.1

## 0.6.6

### Patch Changes

- Updated dependencies [b24c3d0]
- Updated dependencies [b24c3d0]
  - @gpachnanda/plugin-decision-records-common@0.4.0

## 0.6.5

### Patch Changes

- a9fa280: build against Backstage 1.58.0. The three backend packages now depend on `@backstage/plugin-catalog-node` 4, which Backstage 1.58 uses, so install them in an app on Backstage 1.58.
- Updated dependencies [5a30ae4]
- Updated dependencies [56cc99d]
  - @gpachnanda/plugin-decision-records-common@0.3.1

## 0.6.4

### Patch Changes

- 946af46: A record declared by hand in the catalog now says so and links to its file, instead of reporting that it could not be read from git.
- Updated dependencies [af12668]
- Updated dependencies [b88f634]
- Updated dependencies [f09b353]
  - @gpachnanda/plugin-decision-records-common@0.3.0

## 0.6.3

### Patch Changes

- a50eef2: Underlines the links that were still plain text: the repository links in the Explore table, the links inside a record's text, and the links to pull requests and sources. The last release only changed the links to other pages.

## 0.6.2

### Patch Changes

- 7cc7ea5: Fixes the "Show data table" button of the charts. It now says whether the table is open with `aria-expanded`, and it is hidden on narrow screens, where the table is always shown in place of the drawing and the button used to say the table was hidden.
- 7cc7ea5: Shows the headings of a record's text two levels below the page's own, so that a record's "h1" no longer becomes a second top heading on the page, and lets long words and addresses in the text wrap instead of making the page scroll sideways.
- 7cc7ea5: Underlines the links to pages of the app, in tables and in sentences. They had no underline and the same colour as the text round them, so they could not be told from it by anyone who does not see colour.
- 6a19669: Shows an address from a record, a pull request or a check as a link only when it is a web address (`http://` or `https://`). Anything else, such as `javascript:`, is shown as plain text. Also removes the "Record a new decision" link from the empty Explore list, which led to a screen that does not exist.

## 0.6.1

### Patch Changes

- c7d98cd: Stops the "Fix these first" lists from saying "Nothing needs attention" before the first scan has found any records. The endpoint now reports how many items it looked at, and a list with none says that none were found yet and that the first scan can take a few minutes.

## 0.6.0

### Minor Changes

- 90a3e43: Adds "Fix these first": the ten ADRs, RFCs, components and services that most need attention, on the Dashboard and on a new Attention tab. Choose how they are ranked: by failing checks (the default), by a weighted score, or by fixed rules. Every row says which checks it fails. The thresholds, weights, rule order, wording and default ranking are all configuration under `decisionRecords.metrics.attention`. A component with no repository data is counted as not ranked, never as a failure. The endpoint is `GET /metrics/attention`.

### Patch Changes

- 5b6560b: Diagrams now follow the page theme. On a dark page, Mermaid drew dark lines and light boxes with the light default theme, so the arrows were hard to see. A diagram now uses Mermaid's dark theme when the page text is light, and is drawn again when the theme changes.
- 5b6560b: Fixes found by running the demo image. The organisation and sort selects of the Engagement page now sit in one aligned row. Fenced code blocks in a record are boxed and can be scrolled with the keyboard. Template files such as `adr-template.md` and `adr000-template.md` are no longer read as decisions. The default template no longer overrides detection, so a record laid out differently from the Rust or MADR template is no longer scored against it and shown at 0% complete. Two RFC templates were added so that real layouts are recognised: `rfc-rust-legacy` for the Rust layout before 2018 and `rfc-proposal` for free-form proposals such as Kotlin KEEPs.
- Updated dependencies [5b6560b]
  - @gpachnanda/plugin-decision-records-common@0.2.1

## 0.5.3

### Patch Changes

- 137cc7c: Diagrams in records now show their labels. Mermaid drew each label as HTML inside an SVG `foreignObject`, which the SVG sanitiser removes on purpose, so a flowchart showed its boxes with no text. Mermaid now draws the labels as SVG text (`htmlLabels: false`, as the spec requires).

## 0.5.2

### Patch Changes

- No code change. This release publishes the self-contained demo image for the first time: `docker run -p 7007:7007 gautampachnanda/decision-records-demo`.

## 0.5.1

### Patch Changes

- 4f193cb: The search facets now look like an accordion: each group has a chevron that turns when it opens, "Save search", "Clear all" and the filter chips are proper buttons, and the result count has room around it. Nothing about how they work changed.

## 0.5.0

### Minor Changes

- 7f817bc: Search can save a search: its term, result types and filters, under a name, privately or shared with everyone. The search page lists the saved searches, runs one on a click, and lets the owner delete it. The backend gains `GET`, `POST` and `DELETE /saved-searches` and a `saved_searches` table, at most 100 per reader.
- ca399f9: Search gains decision facets in ten groups (kind and status, organisation and owner, template and tags, what it is linked to, source, dates, git activity, health, diagrams and publishing), chips for the active filters with a remove button each, "Clear all", and the number of results in a live region. Documents carry health, discussion and last-updated bands so they can be filtered. There is no sort select, because the search API has no sort order.
- 294a335: ADRs and RFCs now appear in search results with their own item: the type and number, the status as text in a coloured pill, the organisation and repository, a snippet with the matched words marked, a note when the match was inside a diagram, and the owner, update date, health, open pull request and comment count. Search also offers ADRs and RFCs as result types.

## 0.4.0

### Minor Changes

- d20f0c5: A record page now shows **Before and after** for an accepted decision: for each repository behind it, the pull requests merged a week and the median hours to merge, in the complete weeks before and after the decision date, with a caution that this shows change and not cause. Repository facts gain a weekly series of merged pull requests (`pullRequests.weekly`). `decisionRecords.metrics.pages.beforeAfter` replaces the caution. The weekly series is not offered to Tech Insights as a fact.

### Patch Changes

- Updated dependencies [d20f0c5]
  - @gpachnanda/plugin-decision-records-common@0.2.0

## 0.3.0

### Minor Changes

- 5b286b3: Choose how a table starts. `decisionRecords.tables.<table>` sets the column a table is sorted by (`defaultSort`) and the columns it leaves out (`hide`), for every sortable table on the Decisions pages. The backend checks the setting at startup and serves it in `/about`.

## 0.2.0

### Minor Changes

- d1c3e32: The record page shows **What this decision is about**: the services, systems, domains, APIs or resources the record names in `decision-for`, and the repositories behind them. A repository is listed once, even when it holds several of the record's components (a monorepo), and it is taken from the component, so records kept in a central repository point at the right place. A record with no `decision-for` shows nothing.

  The **Repository insights** page under Decisions is removed. Repository health (CI pass rate, commits per week, bus factor, hotspots) is in Tech Insights, where it does not depend on a decision record. `GET /metrics/repositories` is unchanged.

  The Dashboard's "Decision records" figure has a small line of the running total and says in words what the latest month added.

  Names and sentences of the health checks and impact factors, and the four paragraphs on the Quality page, can be changed in settings (`decisionRecords.metrics.checks`, `.impact.factors` and `.pages`), with placeholders for the figures. The built-in wording is unchanged unless you set it.

  Components get a **Decisions** tab listing every decision about them from any repository. The stock ADRs tab, which lists only the component's own folder, is switched off in the demo app.

  The tables on the Quality, Health, Engagement, Adoption and Dashboard tabs can now be sorted by any column and searched, with the result announced to screen readers (FE-TBL-1).

### Patch Changes

- d1c3e32: Fix the template completeness on the Quality page, which showed 60% as 6000%. Waits read as days or years ("5.8 years of 14 days") instead of thousands of hours, in the table and in the action text. The Dashboard says the first read may still be running when there are no records yet.

  The charts use colour: a six-hue palette for bars, lines, gauge, stacked bars and heatmap, each at least 3:1 against both white and black. Patterns, markers, dashes and text still carry the meaning, so nothing depends on colour alone.

  Charts are drawn at their natural size with rounded marks, thin pale patterns and no black outlines. Stacked bars write each segment's value and share above it and its name below it.

## 0.1.0

### Minor Changes

- f032f13: The Dashboard and Adoption tabs now draw real charts: bar charts for status, findings, templates and lifecycles, and a line chart for records created per month. Each chart is plain SVG with a one-sentence summary and a "Show data table" button that gives the same numbers as a table, so nothing depends on seeing the drawing. Series differ by line style and marker shape as well as by position, and a month with no data is a gap, not a zero.
- dd87cf7: Show engagement, review waits, template compliance, links and impact in the UI, each with a text form: an Engagement panel and a Connections panel on every record, and Engagement and Quality as sub-pages of Decisions. Tech Insights gains the facts `participantCount`, `reviewerCount`, `commenterCount` and `hoursToFirstReview`.

  Accessibility fixes found by the new end-to-end tests: tables, chart tables and diagram sources that scroll sideways can now be reached and scrolled by keyboard, and the Explore page stacks its filters and results on a narrow screen instead of cutting the results off.

- dd87cf7: Add a Repository insights tab. It compares the CI pass rate and commits per week of every repository, and shows the pull request lead time, bus factor and hotspots of one repository. Each chart has a text form. Adds the `Gauge`, `StackedBar` and `Heatmap` charts and the `repositories()` client method.

### Patch Changes

- dd87cf7: Document the Engagement, Quality and Repository insights pages in the README and the user guide.
- Updated dependencies [dd87cf7]
- Updated dependencies [dd87cf7]
  - @gpachnanda/plugin-decision-records-common@0.1.0

## 0.0.2

### Patch Changes

- Add search keywords and an Install section with the exact command to each package, so the npm page says how to use it.
- Updated dependencies
  - @gpachnanda/plugin-decision-records-common@0.0.2

## 0.0.1

### Patch Changes

- 49cf7fb: First release (0.0.1). ADRs and RFCs as catalog entities read from local git checkouts, the Decisions page with Explore, Dashboard, Health and Adoption, the record page, Tech Insights checks, and the organisation tree as its own plugin family. The Health tab shows the source control API usage (calls, failures, retries, rate limit left). A GitHub provider that reads repositories, commits, pull requests and reviews through the credentials Backstage already holds (a GitHub App for organisations, a read-only token for personal accounts). Pull requests can be opened by a dedicated GitHub App whose private key stays in HashiCorp Vault (Transit signing), or with the requesting user's own token. The catalog module's default export installs both the catalog module and the authoring module, and a restart scans again after a short delay. GitLab, Bitbucket and Azure DevOps providers, the propose-a-decision screen and Confluence publishing are not part of this release.
- Updated dependencies [49cf7fb]
  - @gpachnanda/plugin-decision-records-common@0.0.1
