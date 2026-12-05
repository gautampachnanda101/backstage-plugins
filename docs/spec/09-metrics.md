---
id: SPEC-09
title: Health and adoption metrics
package: '@gpachnanda/plugin-decision-records-backend (src/metrics)'
depends_on: [SPEC-01, SPEC-02, SPEC-04]
adrs: [ADR009, ADR011, ADR018]
milestone: M6
req_prefix: MET
---

# SPEC-09 · Health and adoption metrics

> **Summary:** This spec gives the exact formulas for the per-record health score, the rollups per repo and
> org, the dashboard KPIs and the adoption metrics. Every threshold and weight is configuration. Every status
> rule uses **categories**, never status ids. The formulas run only in the daily job and are stored in `metric_snapshots`.

## At a glance

|          |                                                                                                                                                                                                |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Code     | `src/metrics/computeHealth.ts`, `computeAdoption.ts`, `computeDashboard.ts` (pure functions)                                                                                                   |
| Inputs   | Decision entities (projected fields), `record_warnings`, `record_status`, `pull_requests`, `pr_records`, `branches`, `publish_state`, catalog Components and Systems with owners, the org tree |
| Output   | One `metric_snapshots` row per org unit per day, plus `__all__`                                                                                                                                |
| Must not | Run on the request path, or branch on a status id                                                                                                                                              |

## 1. Configuration

### Interface

```yaml
decisionRecords:
  metrics:
    staleProposalDays: 30
    staleBranchDays: 14
    healthTarget: 80
    weights: # deductions from 100, per record
      incompleteSections: 25 # multiplied by (1 - completeness)
      staleOpen: 15
      reviewOverdue: 10
      missingOwner: 10
      brokenLink: 5 # per link, capped at 15
      supersededWithoutSuccessor: 10
      numberingIssue: 5
      parseError: 20
      noDecisionFor: 5
      mergedWithoutReview: 10
      publishFailed: 5
      diagramNoAlt: 2 # per diagram, capped at 6 (ADR017)
      unknownStatusOrLifecycle: 5
```

### Rules

- **MET-CFG-1** MUST use the defaults above when a key is absent, and validate that every weight is between 0 and 100. An out-of-range or unknown weight stops the backend at startup with a clear message.
- **MET-CFG-2** MUST read the weights from `decisionRecords.metrics.weights` at startup and use them for every score; they are never hard-coded in a way config cannot change.
- **MET-CFG-3** MUST serve the checks, what each looks at, and the most points each can take off, with the weights in force, at `GET /metrics/scoring`. The Health tab shows them under "How health is scored", so a reader can see why a score is what it is.
- **MET-CFG-4** MUST tell the interface where git data comes from at `GET /about` (`demo` or `scm`). When it is `demo`, the Dashboard, Health and Adoption tabs show a notice that pull requests, approvals and comments are sample data.

## 2. Record health score

### Rules

- **MET-H-1** MUST compute `health = clamp(0, 100, round(100 − Σ deductions))`, using the deductions in MET-H-2 … MET-H-13.
- **MET-H-2** Incomplete sections: `weights.incompleteSections × (1 − completeness)`.
- **MET-H-3** Stale open record: `staleOpen` when `statusCategory = open` **and** there has been no commit or PR activity on the record for more than `staleProposalDays`.
- **MET-H-4** Review overdue: `reviewOverdue` when `reviewBy < today` and the category is `accepted`.
- **MET-H-5** Missing owner: `missingOwner` when the owner is `group:default/unknown` or does not resolve.
- **MET-H-6** Broken links: `brokenLink × count(BROKEN_LINK warnings)`, capped at 15.
- **MET-H-7** Superseded without a successor: `supersededWithoutSuccessor` when the category is `superseded` and no `supersededBy` relation resolves to a record whose category is not `rejected`.
- **MET-H-8** Numbering issue: `numberingIssue` when the record's number is duplicated in its scope, or `NO_NUMBER` is present while numbering is not `none`.
- **MET-H-9** Parse error: `parseError` when any of `BAD_FRONTMATTER`, `RECORD_TOO_LARGE` or `UNKNOWN_TEMPLATE` is present.
- **MET-H-10** No linked entity: `noDecisionFor` when the kind is ADR and `decisionFor` is empty.
- **MET-H-11** Merged without review: `mergedWithoutReview` when the record's latest merged PR has `approvals = 0`.
- **MET-H-12** Publish failed: `publishFailed` when `PUBLISH_FAILED`, `RESTRICTION_CHECK_FAILED` or `DRIFT_DETECTED` is present.
- **MET-H-13** Missing diagram alt text, and unknown status or lifecycle: `diagramNoAlt × count(DIAGRAM_NO_ALT)` (capped at 6), plus `unknownStatusOrLifecycle` when `UNKNOWN_STATUS` or `UNKNOWN_LIFECYCLE` is present.
- **MET-H-14** MUST return a `checks[]` list alongside the score: `{ id, label, passed, deduction, detail }`. The record page Health card renders it.

### Examples

| Record                                                              | Deductions  | Health |
| ------------------------------------------------------------------- | ----------- | ------ |
| Complete, accepted, reviewed, linked, published                     | none        | 100    |
| completeness 0.6, stale open 41 days, no reviews                    | 10 + 15     | 75     |
| superseded with no successor, 2 broken links, 1 diagram without alt | 10 + 10 + 2 | 78     |

### Tests

- [ ] **T-MET-H-1** a test per deduction, the caps, the clamp, and the Examples table (MET-H-1 … MET-H-13)
- [ ] **T-MET-H-2** a custom lifecycle record with `ratified` (accepted) and an expired `reviewBy` gets the review-overdue deduction (MET-H-4, CNV-VOC-3)

## 3. Dashboard KPIs (per unit, including sub-orgs)

### Rules

- **MET-D-1** Records: the count of decision entities whose resolved org is the unit or one of its descendants. Drafts are excluded.
- **MET-D-2** Components with an ADR: `count(Components owned within the unit with ≥1 hasDecision from an ADR in category accepted or open) ÷ count(Components owned within the unit)`, as a percentage.
- **MET-D-3** Median days to decision: the median over records that reached category `accepted` in the period, of `(first observation in category accepted) − (first observation in category open)`. If status history is missing, use the PR `opened_at` → `merged_at` of the PR that introduced the accepted status.
- **MET-D-4** Average health: the mean of the record health scores.
- **MET-D-5** Open proposals: the count of records in category `open`. The stale subset is MET-H-3.
- **MET-D-6** Merged without review: the count of records that have MET-H-11.
- **MET-D-7** RFC → ADR conversion: `count(RFC in category accepted|retired with ≥1 implementedBy ADR) ÷ count(RFC in category accepted|retired)`.
- **MET-D-8** Monthly series: per calendar month in the period, the count of records created (first commit date), split by kind.
- **MET-D-9** Status distribution: counts per **category** (labels come from the lifecycles in the UI).
- **MET-D-10** Git activity (last 30 days): open decision PRs; stale branches (no commit for more than `staleBranchDays`); review comments; unique reviewer hashes; cross-org reviewer share (reviewers whose `authorRef` resolves to a user outside the record's org ÷ resolvable reviewers); average revisions per record (commits per record path).

### Tests

- [ ] **T-MET-D-1** a fixture world with 3 orgs, 2 sub-orgs, 20 records and 30 PRs. The expected numbers for every KPI are computed by hand and kept in the fixture file (MET-D-1 … MET-D-10)
- [ ] **T-MET-D-2** sub-org rollup equals the union of the children, without double counting (MET-D-1)

## 4. Adoption (per unit)

### Rules

- **MET-A-1** MUST produce, per child unit: coverage (MET-D-2), records, median days to decision (MET-D-3), comments per record (`sum(comment_count of PRs linked to records) ÷ records`), merged without review (MET-D-6), and average health.
- **MET-A-2** MUST include the template mix (count per template id) and the lifecycle mix (count per lifecycle id).
- **MET-A-3** MUST include a cross-org link matrix: for each pair of units, the count of `relatesTo`, `decisionFor` or `implements` relations that cross from one unit to the other.

### Tests

- [ ] **T-MET-A-1** the adoption rows and matrix for the fixture world (MET-A-1 … MET-A-3)

## 4a. Engagement (ADR026)

How people take part in decisions: for each record, its repository and pull requests, who reviewed and commented, how many comments, and how fast the first review came. Names are shown only when `decisionRecords.privacy.showLogins` is `true`.

### Rules

- **MET-ENG-1** MUST read `decisionRecords.privacy.showLogins` (boolean, default `false`), and MUST report it as `showLogins` in `GET /about`, so that the UI can say that names are hidden.
- **MET-ENG-2** MUST serve `GET /metrics/engagement?unit=&repo=&sort=&limit=&cursor=`: one row per record with `ref`, `kind`, `title`, `repo` (`owner/name`), `pullRequests` (`number`, `url`, `state`), `comments`, `commenters`, `reviewers`, `approvals`, `participants`, `hoursToFirstReview` and `unresolvedThreads`. `sort` is one of `comments`, `participants`, `hoursToFirstReview` or `title`, descending by comments by default. The list is paginated (`limit` 1 to 100, default 25, an opaque `cursor`) and filtered by organisation unit (with its sub-units) and repository (ADR011).
- **MET-ENG-3** MUST serve `GET /records/:kind/:namespace/:name/engagement`: the same figures for one record, plus each pull request with its `title`, `state`, `openedAt`, `mergedAt`, `hoursToFirstReview`, its `reviewers` (`name`, `approved`) and its `commenters` (`name`, `reviewComments`, `conversationComments`).
- **MET-ENG-4** MUST serve `GET /metrics/contributors?unit=&role=&limit=&cursor=`: people ranked by `comments`, with `reviews`, `approvals` and `records` (how many records they took part in). `role` is `reviewer`, `commenter` or `any` (default). Paginated like MET-ENG-2.
- **MET-ENG-5** MUST name a person (`name`) as the catalog User's display name when a User maps to them, else as the login when `showLogins` is `true`, else leave `name` out and give a `label` of "Unmapped person" plus the first 8 characters of their hash. Logins MUST NOT appear anywhere in a response when `showLogins` is `false`. People are keyed by hash, so counts do not change when the setting does.
- **MET-ENG-6** MUST compute `hoursToFirstReview` as the hours from `openedAt` to `firstReviewAt` of a pull request, and for a record as the median over its pull requests that have one; MUST leave it out when none has.
- **MET-ENG-7** MUST NOT return comment bodies, emails or diffs (NODE-ACT-3), and MUST answer from the stored activity without calling the source control system (ADR011).
- **MET-ENG-8** MUST show, in the UI, a Engagement panel on each record page, an Engagement table and a Top contributors section on the Dashboard, each with a text form that carries the same figures (ADR017, CNV-A11Y-9). When names are hidden, the UI says so and shows the labels of MET-ENG-5.

### Tests

- [ ] **T-MET-ENG-1** `showLogins` defaults to false and is reported by `GET /about` (MET-ENG-1)
- [ ] **T-MET-ENG-2** the engagement table of a fixture with 3 repositories and 6 records returns the hand-computed rows, honours `unit`, `repo`, `sort`, `limit` and `cursor`, and rejects `limit=101` (MET-ENG-2)
- [ ] **T-MET-ENG-3** the record engagement lists each pull request with its reviewers and commenters, and a missing record is a 404 (MET-ENG-3)
- [ ] **T-MET-ENG-4** contributors are ranked by comments, honour `role`, and count each person's records once (MET-ENG-4)
- [ ] **T-MET-ENG-5** with `showLogins` false no login appears in any response; with it true logins appear; a mapped User shows the display name in both; unmapped people get the label and short hash (MET-ENG-5)
- [ ] **T-MET-ENG-6** the median hours to first review over three pull requests (one without a review) and the omitted case (MET-ENG-6)
- [ ] **T-MET-ENG-7** no response contains a field named `body`, `email` or `diff`, and the endpoints make no source control call (MET-ENG-7)
- [ ] **T-MET-ENG-8** the panel, table and contributors render with a text form, show the "names hidden" notice when `showLogins` is false, and pass `jest-axe` (MET-ENG-8)

## 5. Snapshot format and performance

### Rules

- **MET-S-1** MUST store `data` as `{ version: 1, kpis, monthly, statusByCategory, git, adoptionRows, issues: { code: count } }`. Per-record issue lists are **not** stored; they are queried on demand with pagination (BE-MET-4).
- **MET-S-2** MUST compute all units in one pass over the records. Each record is attributed to its unit and to all of the unit's ancestors (the ancestry is precomputed once per job).
- **MET-S-3** MUST finish within 5 minutes for 50,000 records and 5,000 units on the CI reference runner, verified by a benchmark test with generated data.

### Tests

- [ ] **T-MET-S-1** snapshot shape validated with zod (MET-S-1)
- [ ] **T-MET-S-2** the benchmark under budget (MET-S-2, MET-S-3)

## Tech Insights facts (optional module)

The package `@gpachnanda/plugin-tech-insights-backend-module-decision-records` adds one Tech Insights fact retriever, `decisionRecordsFactRetriever`, so that organisations can build scorecards and checks on decisions. The core plugins do not depend on it (ADR019).

### Rules

- **MET-TI-1** MUST read the ADR and RFC entities from the catalog, with the retriever's own service credentials and in pages of at most 200, and MUST NOT call a source control system.
- **MET-TI-2** MUST derive every fact from `spec` (status category, owner, `decisionFor`, completeness, warnings, `reviewBy` and `activity`), and omit a fact it cannot know.
- **MET-TI-3** MUST use `decisionRecords.metrics.staleProposalDays` (default 30) for `isStaleOpen`, the same limit as MET-H-3.
- **MET-TI-4** MUST declare `entityFilter` for the kinds `adr` and `rfc`, and a described schema entry for every fact.
- **MET-TI-8** MUST also provide the engagement facts `participantCount`, `reviewerCount`, `commenterCount` and `hoursToFirstReview` (MET-ENG-6), omitting a fact it cannot know. Facts are numbers: they never carry a login or a name.
- **MET-TI-5** MUST leave the retriever off until `techInsights.factRetrievers.decisionRecordsFactRetriever` is configured. Tech Insights schedules a retriever, and reads checks, only from configuration, and allows one fact checker, so a module cannot switch them on by itself; MET-TI-6 gives the configuration instead.
- **MET-TI-6** MUST ship `defaults.yaml` in the package: a ready `techInsights` section that schedules `decisionRecordsFactRetriever` (cadence, an initial delay so the catalog has loaded, and a time to live) and defines the default checks of MET-TI-7. The install guide adds it with one step, and every value stays overridable in the app's own configuration.
- **MET-TI-7** MUST define these default checks, each limited to the kinds `adr` and `rfc`, each on `decisionRecordsFactRetriever` only, and each on facts that the retriever declares: `decisionNotStaleCheck` (`isStaleOpen` is false), `decisionReviewedBeforeMergeCheck` (`reviewedBeforeMerge` is true), `decisionReviewNotOverdueCheck` (`reviewNotOverdue` is true), `decisionHasOwnerCheck` (`hasOwner` is true), `decisionIsCompleteCheck` (`completenessPercent` is at least 80) and `decisionHasRequiredLinksCheck` (`hasRequiredLinks` is true). Each has a name and a description in plain language.

Facts: `statusCategory`, `daysSinceLastActivity`, `daysOpen`, `daysToDecision`, `commitCount`, `openPullRequests`, `reviewComments`, `unresolvedThreads`, `isStaleOpen`, `reviewedBeforeMerge`, `reviewNotOverdue`, `hasOwner`, `hasRequiredLinks`, `completenessPercent`, `findingCount`, and, from MET-TI-8, `participantCount`, `reviewerCount`, `commenterCount`, `hoursToFirstReview`. The package README lists their meaning.

### Tests

- [x] **T-TI-FACT-1**, **T-TI-FACT-2**, **T-TI-FACT-3**, **T-TI-FACT-4**, **T-TI-FACT-5** the facts of decided, stale, unreviewed, empty and future-dated records (MET-TI-2, MET-TI-3)
- [x] **T-TI-RET-1**, **T-TI-RET-2**, **T-TI-RET-3** the retriever's description, paging, service token and default catalog access (MET-TI-1, MET-TI-4)
- [ ] **T-TI-ENG-1** the engagement facts of a record with two reviewers and three commenters, and their omission for a record without pull requests (MET-TI-8)
- [x] **T-TI-MOD-1**, **T-TI-MOD-2** registration and the configured stale limit (MET-TI-3, MET-TI-5)
- [ ] **T-TI-DEF-1** `defaults.yaml` parses, schedules the retriever with a cadence, an initial delay and a time to live, and is listed in the package `files` (MET-TI-6)
- [ ] **T-TI-DEF-2** the default checks are exactly those of MET-TI-7: each is limited to `adr` and `rfc`, uses only `decisionRecordsFactRetriever` and only facts in its schema, and has a name and a description (MET-TI-7)

## Additional coverage tests

These tests cover MUST rules that the area test lists above do not.

- [x] **T-MET-COV-1** missing weights fall back to defaults; a weight of 120 is rejected (covers MET-CFG-1)
- [x] **T-MET-COV-3** configured weights change the score, and `GET /metrics/scoring` and `GET /about` report them and the data source (covers MET-CFG-2, MET-CFG-3, MET-CFG-4)
- [ ] **T-MET-COV-2** checks[] lists every deduction with id, label, passed and deduction amount (covers MET-H-14)

## Done when

- [ ] Every T-MET test passes with 100% coverage.
- [ ] The dashboard numbers in the dev app match the fixture world's expected values.
