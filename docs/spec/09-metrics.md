---
id: SPEC-09
title: Health and adoption metrics
package: '@gpachnanda/plugin-decision-records-backend (src/metrics)'
depends_on: [SPEC-01, SPEC-02, SPEC-04]
adrs: [ADR009, ADR011, ADR018, ADR026, ADR027]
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

- **MET-REP-12** MUST add to `pullRequests` a list `weekly`, oldest first, with one entry per calendar week (Monday to Sunday, UTC) from the week of `now - windowDays` to the current week: `{ week, merged, medianHoursToMerge? }`, where `week` is the Monday as `YYYY-MM-DD`, `merged` counts the pull requests merged in that week and `medianHoursToMerge` is left out for a week with none. It holds numbers and dates only, and at most 54 entries.
- **MET-BA-1** MUST compare (in the frontend, from the figures the API already serves) a decision's repositories before and after the decision date (`spec.date`, else the first commit) from `weekly`, using only complete weeks: the week of the decision and the current week are left out. It takes the same number of weeks on each side, the ones nearest the decision, at most 8, and MUST say "not enough history" when either side has fewer than 3 complete weeks, naming how many there are on each side.
- **MET-BA-2** MUST show for each side the pull requests merged a week (the mean) and the median hours to merge (the median of the weeks that have one), and the change between the two sides. A figure that cannot be worked out is shown as "not enough data", never zero.
- **MET-BA-3** MUST say, next to any comparison, that it shows what changed around the decision and does not show that the decision caused it, and that a repository shared by several components or decisions covers all of them. The wording is the `beforeAfter` paragraph of `decisionRecords.metrics.pages`, with the built-in text as its default.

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

- **MET-ENG-1** MUST read `decisionRecords.privacy.showLogins` (boolean, default `true`), and MUST report it as `showLogins` in `GET /about`, so that the UI can say that names are hidden.
- **MET-ENG-2** MUST serve `GET /metrics/engagement?unit=&repo=&sort=&limit=&cursor=`: one row per record with `ref`, `kind`, `title`, `repo` (`owner/name`), `pullRequests` (`number`, `url`, `state`), `comments`, `commenters`, `reviewers`, `approvals`, `participants`, `hoursToFirstReview` and `unresolvedThreads`. `sort` is one of `comments`, `participants`, `hoursToFirstReview` or `title`, descending by comments by default. The list is paginated (`limit` 1 to 100, default 25, an opaque `cursor`) and filtered by organisation unit (with its sub-units) and repository (ADR011).
- **MET-ENG-3** MUST serve `GET /records/:kind/:namespace/:name/engagement`: the same figures for one record, plus each pull request with its `title`, `state`, `openedAt`, `mergedAt`, `hoursToFirstReview`, its `reviewers` (`name`, `approved`) and its `commenters` (`name`, `reviewComments`, `conversationComments`).
- **MET-ENG-4** MUST serve `GET /metrics/contributors?unit=&role=&limit=&cursor=`: people ranked by `comments`, with `reviews`, `approvals` and `records` (how many records they took part in). `role` is `reviewer`, `commenter` or `any` (default). Paginated like MET-ENG-2.
- **MET-ENG-5** MUST name a person (`name`) as the catalog User's display name when a User maps to them, else as the login when `showLogins` is `true`, else leave `name` out and give a `label` of "Unmapped person" plus the first 8 characters of their hash. Logins MUST NOT appear anywhere in a response when `showLogins` is `false`. People are keyed by hash, so counts do not change when the setting does.
- **MET-ENG-6** MUST compute `hoursToFirstReview` as the hours from `openedAt` to `firstReviewAt` of a pull request, and for a record as the median over its pull requests that have one; MUST leave it out when none has.
- **MET-ENG-7** MUST NOT return comment bodies, emails or diffs (NODE-ACT-3), and MUST answer from the stored activity without calling the source control system (ADR011).
- **MET-ENG-8** MUST show, in the UI, a Engagement panel on each record page, an Engagement table and a Top contributors section on the Engagement tab, each with a text form that carries the same figures (ADR017, CNV-A11Y-9). When names are hidden, the UI says so and shows the labels of MET-ENG-5.

### Tests

- [x] **T-MET-ENG-1** `showLogins` defaults to true and is reported by `GET /about` (MET-ENG-1)
- [x] **T-MET-ENG-2** the engagement table of a fixture with 3 repositories and 6 records returns the hand-computed rows, honours `unit`, `repo`, `sort`, `limit` and `cursor`, and rejects `limit=101` (MET-ENG-2)
- [x] **T-MET-ENG-3** the record engagement lists each pull request with its reviewers and commenters, and a missing record is a 404 (MET-ENG-3)
- [x] **T-MET-ENG-4** contributors are ranked by comments, honour `role`, and count each person's records once (MET-ENG-4)
- [x] **T-MET-ENG-5** with `showLogins` false no login appears in any response; with it true logins appear; a mapped User shows the display name in both; unmapped people get the label and short hash (MET-ENG-5)
- [x] **T-MET-ENG-6** the median hours to first review over three pull requests (one without a review) and the omitted case (MET-ENG-6)
- [x] **T-MET-ENG-7** no response contains a field named `body`, `email` or `diff`, and the endpoints make no source control call (MET-ENG-7)
- [x] **T-MET-ENG-8** the panel, table and contributors render with a text form, show the "names hidden" notice when `showLogins` is false, and pass `jest-axe` (MET-ENG-8)

## 4b. Review SLA (ADR026)

How long decision pull requests wait for a review, against limits that each organisation sets.

### Rules

- **MET-SLA-1** MUST read `decisionRecords.metrics.reviewSla`: `firstReviewHours` and `decisionDays`, with defaults of 48 and 14 for an ADR and 72 and 30 for an RFC. A value can be overridden per kind (`byKind`) and per organisation unit (`byUnit`), and the most specific one wins: unit and kind, then unit, then kind, then the default. `excludeWeekends` (default `true`) leaves Saturdays and Sundays out of every elapsed time.
- **MET-SLA-2** MUST give each open decision pull request an SLA `status`: `ok` below 75% of the limit, `at-risk` from 75% up to the limit, `breached` beyond it. The elapsed time for a pull request that has no review is counted from `openedAt` to now against `firstReviewHours`; once it has a review, `openedAt` to `mergedAt` or now against `decisionDays`.
- **MET-SLA-3** MUST serve `GET /metrics/sla?unit=&repo=&status=&limit=&cursor=`: a `summary` (counts per status, and `compliance`, the share of pull requests of the last 90 days that got their first review within `firstReviewHours`, counting those still waiting within the limit as undecided, so they are left out until they are reviewed or pass the limit; `null` when none is decided) and, paginated like MET-ENG-2, the pull requests awaiting review with `record`, `repo`, `number`, `url`, `title`, `openedAt`, `elapsedHours`, `limitHours` and `status`, longest wait first.
- **MET-SLA-4** MUST put a call to action on every `at-risk` or `breached` pull request: a link to the pull request and the text "Ask for a review", taken from the call-to-action catalogue (MET-CMP-3).
- **MET-SLA-5** MUST answer from stored activity without calling the source control system (ADR011).

### Tests

- [x] **T-MET-SLA-1** defaults, and the override order unit+kind, unit, kind, default (MET-SLA-1)
- [x] **T-MET-SLA-2** `ok`, `at-risk` and `breached` at 74%, 75% and 101% of the limit, with and without weekends excluded, and the switch from the first-review limit to the decision limit (MET-SLA-1, MET-SLA-2)
- [x] **T-MET-SLA-3** the summary counts and compliance of a fixture, the filters, the paging, longest wait first, and no source control call (MET-SLA-3, MET-SLA-5)
- [x] **T-MET-SLA-4** every at-risk and breached row has its link and action text, and an `ok` row has none (MET-SLA-4)

## 4c. Template compliance and calls to action (ADR026)

Which records do not follow their template, and exactly what to do about it.

### Rules

- **MET-CMP-1** MUST call a record non-compliant when its completeness against the template it was detected as (COM-PARSE-12 to COM-PARSE-16) is below `decisionRecords.metrics.compliance.minCompleteness` (default 80) or it has a finding of a code listed in `decisionRecords.metrics.compliance.blockingFindings` (default `MISSING_REQUIRED_SECTION`, `NO_STATUS`, `UNKNOWN_STATUS`, `NO_TITLE`, `NO_NUMBER`).
- **MET-CMP-2** MUST serve `GET /metrics/compliance?unit=&repo=&template=&limit=&cursor=`: a `summary` (`compliance`, the share of compliant records, overall and per template) and, paginated like MET-ENG-2, the non-compliant records with `ref`, `title`, `repo`, `template`, `completeness`, `missingSections`, `findings` (codes), `fileUrl` and `actions`.
- **MET-CMP-3** MUST give every non-compliant record at least one action, each with a `label`, a `detail` that names the exact missing sections or the finding, and a `link` (the file in the repository, and, when the authoring mode allows it, the pull request flow of `POST /records/pr`). The labels and details come from a call-to-action catalogue, which is data with a built-in default and a configuration override (ADR018, CNV-VOC-1): `decisionRecords.metrics.actions`, keyed by finding code or by `SLA_AT_RISK`, `SLA_BREACHED`, `ORPHAN`, `UNIMPLEMENTED` and `BROKEN_LINK`.
- **MET-CMP-4** MUST show, in the UI, a Compliance section on the Quality tab: the summary, the list with its actions, and a text form that carries the same figures (ADR017, CNV-A11Y-9).

### Tests

- [x] **T-MET-CMP-1** a record at 79% and one at 80%, one with a blocking finding at 100%, and a configured threshold and blocking list (MET-CMP-1)
- [x] **T-MET-CMP-2** the summary per template, the filters and the paging of a fixture (MET-CMP-2)
- [x] **T-MET-CMP-3** each non-compliant record has actions that name its missing sections, a configured label replaces the default, and an unknown code falls back to a generic action (MET-CMP-3)
- [x] **T-MET-CMP-4** the Compliance section renders its list with a text form and passes `jest-axe` (MET-CMP-4)

## 4d. Links and dependencies (ADR026)

How records depend on one another and on the things they are decisions for, from the links in the source.

### Rules

- **MET-LNK-1** MUST build a graph from the links the parser already finds (COM-PARSE-18 to COM-PARSE-20) and the relations of COM-REL: `supersedes` and `supersededBy`, `implements` and `implementedBy` (an RFC and the ADRs that carry it out), `relatesTo`, and `decisionFor` (a record and the component, system, API, resource or domain it decides about).
- **MET-LNK-2** MUST serve `GET /metrics/links?unit=&kind=&flag=&limit=&cursor=`: per record, `inbound` and `outbound` counts per relation, `supersedeChain` (the length of the chain it sits in), `brokenLinks`, and `flags`: `orphan` (no link in or out and no `decisionFor`), `unimplemented` (an accepted RFC with no `implementedBy`), `broken` (has a `BAD_LINK` or `BROKEN_LINK` finding). Paginated like MET-ENG-2.
- **MET-LNK-3** MUST serve `GET /records/:kind/:namespace/:name/links`: the neighbours of one record up to depth 2, each with `relation`, `kind`, `title` and status category.
- **MET-LNK-4** MUST give every flagged record an action (MET-CMP-3), for example "Link this ADR to the RFC or component it belongs to".
- **MET-LNK-5** MUST show the neighbours in the UI both as a graph and as a list that carries the same relations (ADR017, CNV-A11Y-9).

### Tests

- [x] **T-MET-LNK-1** the counts of a fixture with a supersede chain of three, an RFC with two ADRs, and a record that decides for two components (MET-LNK-1, MET-LNK-2)
- [x] **T-MET-LNK-2** the flags `orphan`, `unimplemented` and `broken`, and the `flag` and `kind` filters (MET-LNK-2)
- [x] **T-MET-LNK-3** the neighbourhood to depth 2 and a missing record as a 404 (MET-LNK-3)
- [x] **T-MET-LNK-4** every flagged record has an action (MET-LNK-4)
- [x] **T-MET-LNK-5** the graph and its list carry the same relations, and pass `jest-axe` (MET-LNK-5)

## 4e. Impact index (ADR026)

How useful and influential a decision has been, compared with the others. There is no single industry standard for this, so the index is built from signals that established engineering practice already uses, and it shows every part of its score: the links that make a decision traceable (the ADR practice of Nygard and MADR), how long it stands without being superseded, review practice (time to first review and review before merge, as in Google's engineering practices and the DORA research on lead time), and how widely it is referred to (fan-in of the link graph).

### Rules

- **MET-IMP-1** MUST compute an impact `score` from 0 to 100 per record as the weighted sum of these factors, each scaled from 0 to 1: `reach` (the distinct entities it is a decision for, and the records that refer to it, capped at `reachCap`, default 5), `adoption` (inbound links from other records, capped at `adoptionCap`, default 5), `implementation` (an RFC with `implementedBy` ADRs, or an ADR with `implements` and a merged pull request; else 0), `durability` (days accepted without being superseded, capped at `durabilityDays`, default 365), `engagement` (distinct participants, capped at `engagementCap`, default 5), `timeliness` (the decision made within `decisionDays` of MET-SLA-1) and `reviewed` (reviewed before merge, MET-H-11).
- **MET-IMP-2** MUST read the weights from `decisionRecords.metrics.impact.weights` with the defaults `reach` 25, `adoption` 20, `implementation` 15, `durability` 15, `engagement` 10, `timeliness` 10 and `reviewed` 5, and MUST reject weights that do not add up to 100 at startup, like MET-CFG-1.
- **MET-IMP-3** MUST serve `GET /metrics/impact?unit=&kind=&limit=&cursor=`: per record its `score`, a `factors` list (`id`, `label`, `value`, `points`, `maxPoints`, `detail`) that adds up to the score, its `percentile` among records of the same kind, and a `band`: `high` for the top 10%, `low` for the bottom 10%, else `typical`, or `not-enough-data` when fewer than 10 records of that kind exist. Paginated like MET-ENG-2, highest score first.
- **MET-IMP-4** MUST derive every factor from git activity, the links in the source or the stored metrics, with no manual input, and MUST NOT call the source control system (ADR011).
- **MET-TXT-1** MUST read the name and the sentence of every health check (`decisionRecords.metrics.checks.<id>.label|detail`) and of every impact factor (`decisionRecords.metrics.impact.factors.<id>.label|detail`, and `detailNotMet` for `implementation`, `timeliness` and `reviewed`) from configuration, with the built-in wording as the default (ADR018, CNV-VOC-1). A sentence is a template: `{name}` is replaced by the figure the check or factor offers, and an unknown name is left as written. A passed check always reads "OK".
- **MET-TXT-2** MUST reject at startup, naming the setting, a check or factor name that does not exist, a key that does not belong, a label over 80 characters, an empty sentence, or a sentence over 300 characters.
- **MET-TBL-1** MUST read `decisionRecords.tables.<table>` (a table id of lower-case letters, digits and hyphens, at most 64 characters), each with an optional `defaultSort: { column, descending }` and an optional `hide` list of at most 20 column ids, reject at startup, naming the setting, any other key or a malformed id, and serve the result in `/about` as `tables`. Table and column ids are those the frontend gives each table (FE-TBL-2); one it does not know is ignored.
- **MET-TXT-3** MUST read the four Quality page paragraphs (`compliance`, `sla`, `links`, `impact`) from `decisionRecords.metrics.pages` (at most 600 characters each) and serve the wording in force, with `{minCompleteness}` filled in, as `pageNotes` in `GET /about`. The page shows what the backend sends.
- **MET-IMP-5** MUST show the impact in the UI as a ranked list with each record's factors, and a text form that carries the same figures (ADR017, CNV-A11Y-9). The page MUST say how the score is made and that it is an indicator to read together with the record, not a verdict.

### Tests

- [x] **T-MET-IMP-1** each factor at its lower bound, at its cap and past it, for a fixture record (MET-IMP-1)
- [x] **T-MET-IMP-2** default weights add up to 100; weights of 99 or 101 are rejected naming the key; configured weights change the score (MET-IMP-2)
- [x] **T-MET-IMP-3** the factors of a record add up to its score; percentile and band for 12 records of one kind, and `not-enough-data` for 9 (MET-IMP-3)
- [x] **T-MET-IMP-4** no source control call and no manual input is needed to score the fixture world (MET-IMP-4)
- [x] **T-MET-TBL-1** table settings are accepted, defaults to none, and a bad id, an unknown key, a long hide list and an empty column are rejected naming the setting (MET-TBL-1)
- [x] **T-MET-TBL-2** /about serves the configured table settings, and an empty object when there are none (MET-TBL-1)
- [x] **T-REP-12** the weekly series has one entry per week of the window, counts merged pull requests and leaves out the median for a week with none (MET-REP-12)
- [x] **T-MET-BA-1** a decision with enough complete weeks on both sides is compared over the same number of weeks, nearest the decision (MET-BA-1)
- [x] **T-MET-BA-2** fewer than 3 complete weeks on a side, a missing date or no series gives "not enough history" with the counts (MET-BA-1)
- [x] **T-MET-BA-3** the mean merged a week, the median hours, the change, and "not enough data" for a figure that cannot be worked out (MET-BA-2)
- [x] **T-MET-BA-4** the `beforeAfter` page paragraph has a default and can be replaced (MET-BA-3)
- [x] **T-MET-TXT-1** placeholders are filled and unknown ones left as written (MET-TXT-1)
- [x] **T-MET-TXT-2** configured names and sentences are accepted; an unknown name, an unknown key, a long label and an empty sentence are rejected naming the setting (MET-TXT-2)
- [x] **T-MET-TXT-3** the four page paragraphs, their defaults and the completeness limit filled in; anything else is rejected (MET-TXT-3)
- [x] **T-MET-TXT-4** impact factors use the configured name, sentence and not-met sentence, and reject an unknown factor (MET-TXT-1)
- [x] **T-MET-TXT-5** health checks use the configured wording, and a passed check still reads OK (MET-TXT-1)
- [x] **T-MET-TXT-6** the Quality page shows the paragraphs the backend sends, and none when it sends none (MET-TXT-3)
- [x] **T-MET-IMP-5** the impact list renders with factors, a text form and the explanatory note, and passes `jest-axe` (MET-IMP-5)

## 4f. Needs attention (ADR029)

A ranked "fix these first" list for ADRs, RFCs, components and services. It answers "where do I start?", which the grouped Health list and the Quality table do not.

### Rules

- **MET-ATT-1** MUST serve `GET /metrics/attention?kind=&rank=&unit=&limit=&cursor=`. `kind` is one of `adr`, `rfc`, `component` or `service` (a Component with `spec.type: service`; every other Component is `component`). `rank` is `checks`, `score` or `rules` (default `decisionRecords.metrics.attention.rank`, which defaults to `checks`). `unit` filters by the organisation unit of the owner, as in MET-ENG-2; a unit that does not exist is a 404, as for the other unit endpoints, and an empty or repeated `rank` means the configured one. The `ref` of a record is built from the namespace the record lives in, not a fixed `default`. The list is paginated (`limit` 1 to 50, default 10, an opaque `cursor`).
- **MET-ATT-2** MUST return, per item, its `ref`, `kind`, `title`, `rank` (1 is first), `score` (0 to 100, 100 is healthy), `failing` (the number of failing checks) and `reasons`: the failing checks, each with `id`, `label`, `detail` and `points`. An item with no failing check is not listed. The response also holds `total` (the items listed over all pages), `considered` (how many items of the kind were looked at, failing or not, so that no records yet, which is 0, can be told from records with nothing wrong), `unranked` (MET-ATT-6) and the `rank` in force. The name and the sentence of each check are configuration, `decisionRecords.metrics.attention.checks.<id>.label|detail`, with built-in wording as the default (MET-TXT-1, MET-TXT-2); the record checks keep the wording of the health checks.
- **MET-ATT-3** MUST, for `rank=checks`, order by the number of failing checks, highest first, then by the sum of their points, then by title. An item's points are its deductions: for a record those of its health checks (MET-H-1), for a repository the weight of each failing check (MET-ATT-4).
- **MET-ATT-4** MUST, for `rank=score`, order by `score`, lowest first, then by the number of failing checks, then by title. For a record the score is its health score (MET-H-1). For a component or service it is 100 minus the deductions of the repository checks (MET-ATT-5), with the weights of `decisionRecords.metrics.attention.weights`: `ciFailing` 30, `slowFirstReview` 20, `mergedWithoutReview` 15, `lowBusFactor` 15, `staleBranches` 10 and `noRecentRelease` 10, each 0 to 100.
- **MET-ATT-5** MUST derive the repository checks from the stored `repository-insights` facts, never from Tech Insights or source control (ADR011, ADR019): `ciFailing` (`defaultBranchCiPassing` is false), `slowFirstReview` (`medianHoursToFirstReview` above `reviewSlaHours`, default 24), `mergedWithoutReview` (`mergedWithoutReviewPercent` above `maxMergedWithoutReviewPercent`, default 20), `lowBusFactor` (`busFactor` below `minBusFactor`, default 2), `staleBranches` (`staleBranchCount` above `maxStaleBranches`, default 0) and `noRecentRelease` (`daysSinceLastRelease` above `maxDaysSinceRelease`, default 180). The thresholds are `decisionRecords.metrics.attention.thresholds`. The first, third and fourth defaults, and the review and branch defaults, equal those of the Tech Insights checks in `defaults.yaml`.
- **MET-ATT-6** MUST leave out of the ranking, and count in `unranked`, a component or service with no repository facts, and MUST NOT count a fact it could not read as a failing check.
- **MET-ATT-7** MUST, for `rank=rules`, order by the first rule that an item meets, then by the points of that check, then by title. For a record the rules are, in order: `review-overdue`, `stale-open`, `merged-without-review`, `completeness`, `missing-owner`. For a component or service: `ciFailing`, `mergedWithoutReview`, `slowFirstReview`, `lowBusFactor`, `staleBranches`, `noRecentRelease`. The sequence is `decisionRecords.metrics.attention.rules.<kind>`, a list of those ids; an id that does not exist is rejected at startup.
- **MET-ATT-8** MUST validate `decisionRecords.metrics.attention` at startup and reject, naming the setting, a rank that does not exist, a weight outside 0 to 100, a negative threshold, a repeated or unknown id in a rule list and any key that does not belong (ADR018, CNV-VOC-1). Nothing in this section is hard-coded in the frontend.
- **MET-ATT-9** MUST answer from the stored snapshot and the stored `repository-insights` entities, in bounded pages, with no call to source control (ADR011).

### Tests

- [ ] **T-MET-ATT-1** the endpoint returns the fields of MET-ATT-1 and MET-ATT-2 for all four kinds, honours `unit`, `limit` and `cursor`, and rejects `limit=51`, an unknown `kind` or `rank` and an unknown `unit` (404), uses the configured rank for an empty `rank`, and refs a record in its own namespace (MET-ATT-1, MET-ATT-2)
- [ ] **T-MET-ATT-2a** `considered` counts the items of the kind that were looked at, failing or not, only those the unit allows, and is 0 when there are none (MET-ATT-2)
- [ ] **T-MET-ATT-2** `rank=checks` orders a fixture of records by failing checks, then points, then title (MET-ATT-3)
- [ ] **T-MET-ATT-3** `rank=score` orders records by health score and components by the weighted deductions, and configured weights change the order (MET-ATT-4)
- [ ] **T-MET-ATT-4** each repository check at, below and above its threshold, and the thresholds from configuration (MET-ATT-5)
- [ ] **T-MET-ATT-5** a component with no repository facts is counted in `unranked`, is not listed and is never a failure; a fact that could not be read is not a failing check (MET-ATT-6)
- [ ] **T-MET-ATT-6** `rank=rules` follows the default sequence and a configured sequence, and breaks ties by the points of that check, then by title (MET-ATT-7)
- [ ] **T-MET-ATT-7** startup rejects each invalid setting of MET-ATT-8, naming it
- [ ] **T-MET-ATT-8** the endpoint makes no source control call and reads no more than one page of entities per request (MET-ATT-9)
- [ ] **T-MET-ATT-9** the default repository thresholds equal those of the repository checks in the package `defaults.yaml` (MET-ATT-5)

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
- [x] **T-TI-ENG-1** the engagement facts of a record with two reviewers and three commenters, and their omission for a record without pull requests (MET-TI-8)
- [x] **T-TI-MOD-1**, **T-TI-MOD-2** registration and the configured stale limit (MET-TI-3, MET-TI-5)
- [ ] **T-TI-DEF-1** `defaults.yaml` parses, schedules the retriever with a cadence, an initial delay and a time to live, and is listed in the package `files` (MET-TI-6)
- [ ] **T-TI-DEF-2** the default checks are exactly those of MET-TI-7: each is limited to `adr` and `rfc`, uses only `decisionRecordsFactRetriever` and only facts in its schema, and has a name and a description (MET-TI-7)

## Repository insights (ADR027)

The **catalog module** reads each repository through the source-control provider and writes one Resource entity per repository (`spec.type: repository-insights`) that carries the facts (ADR020: the entity is the contract). The Tech Insights module adds a second retriever, `repositoryFactRetriever`, that reads those entities, and the decision-records backend serves them. Neither of them calls source control, so MET-TI-1 still holds for both retrievers.

### Rules

- **MET-REP-1** MUST (in the catalog module) read each Component that has `backstage.io/source-location` from the catalog, in pages of at most 200, and read its repository only through the source-control provider's API (SPEC-05), never through `UrlReader`. When the source location is not in a repository an integration supports (the demo uses `local://`), the repository named by the `github.com/project-slug` annotation is used instead. A repository the provider does not support is skipped, and its facts are omitted. The module writes one Resource entity per repository, named after the Component, with `spec.type: repository-insights`, and `spec.owner`, and the facts in `spec.insights` (MET-REP-11).
- **MET-REP-2** MUST be incremental and bounded (ADR011): a repository whose default-branch head and newest pull request update are unchanged since the last run is not read again until `refreshHours` (default 24) have passed, so that time-based facts stay true, every call has a fixed page size and a fixed upper bound (50 pull requests with their reviews, 30 branches, 300 commits of which the newest 50 list their files), a run reads at most `techInsights.repositoryInsights.maxRepositories` repositories (default 200), a repository that fails keeps its previous facts and never stops the others, and the per-host rate limit and circuit of SPEC-05 apply.
- **MET-REP-3** MUST provide the pull request facts `openPullRequests`, `oldestOpenPullRequestDays`, `medianHoursToFirstReview`, `medianReviewHours`, `medianHoursToMerge`, `mergedPerWeek` and `mergedWithoutReviewPercent`, over a window of `windowDays` (default 90).
- **MET-REP-4** MUST provide the CI facts `defaultBranchCiPassing`, `ciPassRatePercent` (over 30 days), `meanCiMinutes`, `ciRerunPercent` and `testsPassing`, from workflow runs and check runs. A repository without workflows omits them.
- **MET-REP-5** MUST provide the branch and change facts `staleBranchCount` (no commit for `staleBranchDays`, default 30), `unmergedBranchCount`, `commitsPerWeek`, `changedFilesPerWeek` and `daysSinceLastRelease`.
- **MET-REP-6** MUST provide the ownership facts `topAuthorSharePercent`, `activeAuthors` (over `windowDays`), `busFactor` (the fewest authors who made at least 50% of the commits) and `hasCatalogOwner`. Authors are counted by the salted hash of ADR009, and a fact never carries a login or name.
- **MET-REP-7** MUST provide `hotspots`: up to `hotspotCount` (default 10) files with the highest churn times size over `windowDays`, each with its path, change count and size in bytes, ranked by their product. Size is a proxy for complexity, and the facts and the UI say so. Paths are repository content: they are sanitised before display (security.md).
- **MET-REP-8** MUST read every threshold, window and count from `techInsights.repositoryInsights` (`enabled` default true, `windowDays`, `staleBranchDays`, `hotspotCount`, `maxRepositories`, `refreshHours` and `concurrency`) with the defaults above (ADR018), and write no facts when `enabled` is false, validate it with a schema, and ship default checks in `defaults.yaml`: `repoCiPassingCheck`, `repoPrFlowHealthyCheck` (median hours to first review at most `reviewSlaHours`), `repoBusFactorCheck` (`busFactor` at least 2) and `repoNoStaleBranchesCheck`.
- **MET-REP-9** MAY read coverage and the quality gate from SonarQube or Codecov (`coveragePercent`, `qualityGatePassing`) only when `techInsights.repositoryInsights.quality` has a URL and a token (ADR019). It is off by default, the token is never logged or returned, and without it the two facts are omitted and nothing fails.
- **MET-REP-10** MUST return the repository facts through the decision-records backend, read from the `repository-insights` entities in the catalog (ADR020), as `GET /metrics/repositories` (paginated, 1 to 100, default 25, sorted by name) and `GET /metrics/repositories/:name`, for API consumers. The Decisions pages show no generic repository view (ADR027, amended): repository health is read in Tech Insights. The response carries numbers and paths only.

- **MET-SUB-1** MUST read a component's repository from `backstage.io/source-location` (a web address of the form `https://host/owner/name[/tree|blob/branch/path]`, also GitLab's `/-/`), else from `github.com/project-slug`. The folder after the branch is kept. A source location that is not a web address is shown as text. No annotation means no repository.
- **MET-SUB-2** MUST follow each entity a record names in `spec.decisionFor` to components: a Component is itself, a System and a Domain (through its Systems) are the components they hold (`hasPart`), an API is the component that provides it (`apiProvidedBy`), a Resource is the components that depend on it (`dependencyOf`).
- **MET-SUB-3** MUST list a repository once, however many of the record's components it holds, with each component and its folder. The repository comes from the component, never from where the record file is stored (`decisions.backstage.io/repo`).
- **MET-SUB-4** MUST list components with no repository separately and MUST NOT treat a record with no subject, or a repository with no record, as unhealthy.
- **MET-SUB-5** MUST look up at most 200 components per record and say when there were more (ADR011).

- **MET-REP-11** MUST keep the facts of one repository on its `repository-insights` entity as `spec.insights`: `{ collectedAt, headSha, windowDays, pullRequests, ci, branches, ownership, hotspots, quality? }`. Each group holds only the numbers named in MET-REP-3 to MET-REP-7 and MET-REP-9, and a fact that could not be read is left out, never zero. The entity holds no login, no name and no file content.

### Tests

- [x] **T-REP-1** the pull request facts of a fixture repository, including a merged-without-review pull request (MET-REP-3)
- [x] **T-REP-2** the CI facts from workflow-run and check-run fixtures, and their omission without workflows (MET-REP-4)
- [x] **T-REP-3** stale and unmerged branches and the weekly change counts (MET-REP-5)
- [x] **T-REP-4** bus factor and top-author share from hashed authors, and no login in any fact (MET-REP-6)
- [x] **T-REP-5** hotspot ranking, the count limit and path sanitising (MET-REP-7)
- [x] **T-REP-6** an unchanged repository is not read again, the repository limit and paging hold, and a rate-limited host is skipped (MET-REP-1, MET-REP-2)
- [x] **T-REP-7** the configuration schema rejects a bad window and the defaults parse; `defaults.yaml` lists the four checks (MET-REP-8)
- [x] **T-REP-8** the optional quality reader is off without configuration, and a failing reader omits its facts without logging the token (MET-REP-9)
- [x] **T-REP-10** the catalog module writes one `repository-insights` Resource per repository, with the facts under `spec.insights` and no login, and removes it when the Component goes (MET-REP-11)
- [x] **T-REP-9** `GET /metrics/repositories` paginates, validates `limit`, and returns no login (MET-REP-10)

## Additional coverage tests

These tests cover MUST rules that the area test lists above do not.

- [x] **T-MET-COV-1** missing weights fall back to defaults; a weight of 120 is rejected (covers MET-CFG-1)
- [x] **T-MET-COV-3** configured weights change the score, and `GET /metrics/scoring` and `GET /about` report them and the data source (covers MET-CFG-2, MET-CFG-3, MET-CFG-4)
- [ ] **T-MET-COV-2** checks[] lists every deduction with id, label, passed and deduction amount (covers MET-H-14)

## Done when

- [ ] Every T-MET test passes with 100% coverage.
- [ ] The dashboard numbers in the dev app match the fixture world's expected values.
