# Settings reference

> **In short:** every setting these plugins read, what it does, its default, and an example. Settings go in
> `app-config.yaml`, or in `app-config.local.yaml` for your own computer. You only need
> `decisionRecords.privacy.identitySalt` and a list of repositories. Everything else has a default.

## How settings work

Backstage settings are written in YAML, a format that uses indentation. A dotted name such as
`decisionRecords.privacy.identitySalt` means "the key `identitySalt`, inside `privacy`, inside `decisionRecords`":

```yaml
decisionRecords:
  privacy:
    identitySalt: a-long-random-string
```

You can read a value from an environment variable instead of writing it in the file, for example
`identitySalt: ${DECISIONS_SALT}`. Backstage checks your settings when it starts, and refuses to start with a
clear message when one is wrong.

## The smallest useful settings

```yaml
decisionRecords:
  privacy:
    identitySalt: a-long-random-string
  discovery:
    repos:
      - https://github.com/your-org/your-repo
```

## Decision records (`decisionRecords`)

`decisionRecords` holds the settings of all the decision-records plugins.

### Privacy (`decisionRecords.privacy`)

| Setting                                | What it does                                                                                                                                                                                                                  | Default |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| `decisionRecords.privacy`              | Groups privacy settings                                                                                                                                                                                                       |         |
| `decisionRecords.privacy.identitySalt` | A secret string. Names from git are scrambled with it before they are stored. At least 8 characters. **Required.**                                                                                                            | none    |
| `decisionRecords.privacy.showLogins`   | Show the GitHub username of authors, reviewers and commenters in the engagement views. `false` hides them: only people a catalog User maps to are named, the rest are a short code. Comment text and emails are never stored. | `true`  |

Keep the salt the same over time. If you change it, the stored scrambled names no longer match, and activity
counts per person start again.

The engagement views name who reviewed and commented. Make sure your staff know this, or set `showLogins: false`. A change applies to
activity collected after it; activity stored while names were hidden stays unnamed until the next full scan.

### Finding repositories (`decisionRecords.discovery`)

| Setting                                 | What it does                                                                                                                                                  | Default |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| `decisionRecords.discovery`             | Groups discovery settings                                                                                                                                     |         |
| `decisionRecords.discovery.repos`       | A list of repositories to read. Each is a web address, or an object with a `url`, an optional `ref` (branch) and an optional `config` (where the records are) | empty   |
| `decisionRecords.discovery.targets`     | A list of places to look in, such as a whole organisation. Each has a `kind`, a `host` and what to look in. See below                                         | empty   |
| `decisionRecords.discovery.exclude`     | A list of patterns of the form `host/owner/name` to leave out. `*` matches any text                                                                           | empty   |
| `decisionRecords.discovery.concurrency` | How many repositories to read at the same time, from 1 to 64                                                                                                  | `8`     |

For GitHub, a target looks like this. `topics` is optional, and keeps only repositories with one of those topics:

```yaml
decisionRecords:
  discovery:
    targets:
      - kind: github-org
        host: github.com
        org: your-org-or-user-name
        topics: [decisions]
    exclude:
      - github.com/your-org/archive-*
```

Other kinds (`gitlab-group`, `bitbucket-workspace`, `azure-project`) are accepted in the settings, but they
are not read yet. For a GitLab group, `includeSubgroups` defaults to `true`.

### Files that only point somewhere else (`decisionRecords.scan.stubs`)

Some repositories keep a file that says only "Moved to ..." where a record used to be. That file is not a decision, so the scan leaves it out. It is counted, and the log names each skipped file.

A file is skipped only when it is short **and** starts like a redirect. A short record such as "We moved to Postgres because ..." is kept.

| Setting                               | What it does                                                                                                       | Default                                 |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------- |
| `decisionRecords.scan`                | Groups the settings for what the scan leaves out                                                                   |                                         |
| `decisionRecords.scan.stubs`          | Groups the redirect-stub settings                                                                                  |                                         |
| `decisionRecords.scan.stubs.enabled`  | `false` keeps every file as a record                                                                               | `true`                                  |
| `decisionRecords.scan.stubs.maxChars` | A body longer than this is always a record                                                                         | `400`                                   |
| `decisionRecords.scan.stubs.patterns` | Expressions tested, ignoring case, at the start of the body. A list replaces the built-in ones, e.g. `^moved\s+to` | "Moved to ...", "has become a proposal" |

### How often to read (`decisionRecords.schedule`)

| Setting                    | What it does                                                                          | Default                                             |
| -------------------------- | ------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `decisionRecords.schedule` | How often Backstage reads the repositories. Uses Backstage's standard schedule format | every 30 minutes, first read 15 seconds after start |

```yaml
decisionRecords:
  schedule:
    frequency: { minutes: 60 }
    timeout: { minutes: 50 }
    initialDelay: { seconds: 30 }
```

### How often to index for search (`decisionRecords.search.schedule`)

| Setting                           | What it does                                                                                                            | Default                                           |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `decisionRecords.search`          | Groups the search settings                                                                                              |                                                   |
| `decisionRecords.search.schedule` | How often the records are added to the search index. Uses Backstage's standard schedule format. Needs the search module | every 10 minutes, first run 3 seconds after start |

```yaml
decisionRecords:
  search:
    schedule:
      frequency: { minutes: 10 }
      timeout: { minutes: 15 }
```

A new app indexes before the catalog has read the records, so the first run finds nothing. The module therefore
repeats that first run until it finds records:

| Setting                                                 | What it does                                                                 | Default |
| ------------------------------------------------------- | ---------------------------------------------------------------------------- | ------- |
| `decisionRecords.search.retryWhenEmpty`                 | Groups the settings for repeating a first run that found no records          |         |
| `decisionRecords.search.retryWhenEmpty.attempts`        | How many more runs to make after a first run that found no records. 0 is off | 10      |
| `decisionRecords.search.retryWhenEmpty.intervalSeconds` | Seconds between those runs                                                   | 30      |

```yaml
decisionRecords:
  search:
    retryWhenEmpty:
      attempts: 20
      intervalSeconds: 15
```

### The catalog (`decisionRecords.catalog`)

| Setting                             | What it does                                  | Default   |
| ----------------------------------- | --------------------------------------------- | --------- |
| `decisionRecords.catalog`           | Groups catalog settings                       |           |
| `decisionRecords.catalog.namespace` | The catalog namespace that records are put in | `default` |

### Defaults for new records (`decisionRecords.defaults`)

| Setting                                       | What it does                                                                                                                                        | Default  |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `decisionRecords.defaults`                    | Groups defaults                                                                                                                                     |          |
| `decisionRecords.defaults.authoring`          | Groups settings about writing records                                                                                                               |          |
| `decisionRecords.defaults.authoring.mode`     | `readonly` (nobody writes from Backstage), `pr` (writes open a pull request) or `db` (kept in Backstage). For now you write records in git yourself | `pr`     |
| `decisionRecords.defaults.authoring.target`   | Where a new record goes: `central`, `component` or `ask`                                                                                            | `ask`    |
| `decisionRecords.defaults.templates`          | Groups the default templates                                                                                                                        |          |
| `decisionRecords.defaults.templates.ADR`      | The template used for a new ADR                                                                                                                     | built in |
| `decisionRecords.defaults.templates.RFC`      | The template used for a new RFC                                                                                                                     | built in |
| `decisionRecords.defaults.lifecycles`         | Groups the default lifecycles                                                                                                                       |          |
| `decisionRecords.defaults.lifecycles.ADR`     | The set of statuses used for ADRs                                                                                                                   | built in |
| `decisionRecords.defaults.lifecycles.RFC`     | The set of statuses used for RFCs                                                                                                                   | built in |
| `decisionRecords.defaults.templateLifecycles` | Which statuses a template uses, when you want other ones than it brings: a template id, then the id of a lifecycle of the same kind                 | none     |

A repository can override these in its own `.backstage/decisions.yaml`. The repository wins over these defaults.

#### Which statuses a template uses

Most templates use the statuses of the default set for their kind. Two bring their own, because their own documents use other words: `gareth-morgan` reads Draft, Active, Deprecated and Superseded, and `edgex` reads Pending, Approved, Amended and Deprecated. The plugin picks the statuses from the template it finds in the record’s text, so a record that says `ACTIVE` under its `Status` heading is read as accepted, with no setting at all.

To use other statuses with a template, name them in `decisionRecords.defaults.templateLifecycles`, with the lifecycle added under `decisionRecords.lifecycles`:

```yaml
decisionRecords:
  lifecycles:
    - id: acme-flow
      kind: ADR
      title: Acme flow
      initial: raised
      statuses:
        - { id: raised, label: Raised, category: open }
        - { id: live, label: Live, category: accepted, synonyms: [active] }
  defaults:
    templateLifecycles:
      gareth-morgan: acme-flow
```

The template and the lifecycle must both exist and be of the same kind, an ADR template with an ADR lifecycle and an RFC template with an RFC lifecycle. If one is missing or they do not match, Backstage stops at start and says which. A repository can still choose a lifecycle for one folder with `lifecycle` in `.backstage/decisions.yaml`, and that wins over both.

### Your own statuses, templates and tags

| Setting                         | What it does                                                                                                                                                             | Default |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------- |
| `decisionRecords.lifecycles`    | A list of extra sets of statuses. Each has an `id` and a list of statuses, each with a `category` (open, accepted, rejected, superseded and so on) and optional synonyms | none    |
| `decisionRecords.templates`     | A list of extra templates for new records                                                                                                                                | none    |
| `decisionRecords.taxonomy`      | Groups the list of allowed tags                                                                                                                                          |         |
| `decisionRecords.taxonomy.tags` | The tags that records may carry. Anything else is reported                                                                                                               | any tag |

Statuses and templates are settings, not code. You can add yours without changing the plugin.

### Checks on records (`decisionRecords.rules`)

| Setting                 | What it does                                                                                                                                                                                                | Default         |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| `decisionRecords.rules` | Extra and switched-off checks. Checks apply in layers: all records (`disabled`, `custom`), then a kind (`kinds.ADR`, `kinds.RFC`), then a type (`types.<id>`, with its `kind`). A template can add its own. | built-in checks |

```yaml
decisionRecords:
  rules:
    disabled: []
    types:
      security:
        kind: ADR
        label: Security
        custom:
          - { code: SEC_OWNER, check: frontmatter-required, field: owner }
  findings:
    SEC_OWNER:
      label: Security decision without an owner
      explanation: A security decision must name who answers for it.
      fix: Add an owner to the facts at the top of the file.
```

### The wording of problems (`decisionRecords.findings`)

| Setting                    | What it does                                                                                                                                                       | Default       |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------- |
| `decisionRecords.findings` | Reword the problems shown on record pages. Each key is a problem code. Under it you can set `label`, `explanation` and `fix`. A code that is not built in is added | built-in text |

### Health and numbers (`decisionRecords.metrics`)

| Setting                                                                      | What it does                                                                                                                                                                                                               | Default                                                                                                   |
| ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `decisionRecords.metrics`                                                    | Groups the settings for the numbers                                                                                                                                                                                        |                                                                                                           |
| `decisionRecords.metrics.staleProposalDays`                                  | Days without activity before an open proposal counts as stale                                                                                                                                                              | `30`                                                                                                      |
| `decisionRecords.metrics.cacheSeconds`                                       | Seconds a worked-out result is reused before it is worked out again                                                                                                                                                        | `60`                                                                                                      |
| `decisionRecords.metrics.reviewSla`                                          | How long a decision pull request may wait for its first review (`firstReviewHours`) and for a decision (`decisionDays`); override per kind (`byKind`) and per organisation unit (`byUnit`); `excludeWeekends`              | ADR 48 h and 14 d, RFC 72 h and 30 d, weekends left out                                                   |
| `decisionRecords.metrics.reviewSla.firstReviewHours`                         | Hours a pull request may wait for its first review                                                                                                                                                                         | `48` (ADR), `72` (RFC)                                                                                    |
| `decisionRecords.metrics.reviewSla.decisionDays`                             | Days a pull request may stay open before it is decided                                                                                                                                                                     | `14` (ADR), `30` (RFC)                                                                                    |
| `decisionRecords.metrics.reviewSla.excludeWeekends`                          | Leave Saturdays and Sundays out of the wait                                                                                                                                                                                | `true`                                                                                                    |
| `decisionRecords.metrics.reviewSla.byKind`                                   | Limits for one kind of record, under `ADR` or `RFC`                                                                                                                                                                        | built in                                                                                                  |
| `decisionRecords.metrics.reviewSla.byKind.ADR`                               | Limits for ADRs                                                                                                                                                                                                            | built in                                                                                                  |
| `decisionRecords.metrics.reviewSla.byKind.ADR.firstReviewHours`              | Hours to a first review for ADRs                                                                                                                                                                                           | `48`                                                                                                      |
| `decisionRecords.metrics.reviewSla.byKind.ADR.decisionDays`                  | Days to a decision for ADRs                                                                                                                                                                                                | `14`                                                                                                      |
| `decisionRecords.metrics.reviewSla.byKind.RFC`                               | Limits for RFCs                                                                                                                                                                                                            | built in                                                                                                  |
| `decisionRecords.metrics.reviewSla.byKind.RFC.firstReviewHours`              | Hours to a first review for RFCs                                                                                                                                                                                           | `72`                                                                                                      |
| `decisionRecords.metrics.reviewSla.byKind.RFC.decisionDays`                  | Days to a decision for RFCs                                                                                                                                                                                                | `30`                                                                                                      |
| `decisionRecords.metrics.reviewSla.byUnit`                                   | Limits for one organisation unit, by unit name, with the same keys                                                                                                                                                         | built in                                                                                                  |
| `decisionRecords.metrics.compliance`                                         | When a record does not follow its template: `minCompleteness` (percent) and `blockingFindings` (finding codes)                                                                                                             | `80`, and the five blocking codes                                                                         |
| `decisionRecords.metrics.compliance.minCompleteness`                         | Percent complete below which a record does not follow its template                                                                                                                                                         | `80`                                                                                                      |
| `decisionRecords.metrics.compliance.blockingFindings`                        | Finding codes that make a record non-compliant whatever its completeness                                                                                                                                                   | the five blocking codes                                                                                   |
| `decisionRecords.metrics.impact`                                             | The impact index: `weights` for `reach`, `adoption`, `implementation`, `durability`, `engagement`, `timeliness`, `reviewed` (must add up to 100) and the caps `reachCap`, `adoptionCap`, `durabilityDays`, `engagementCap` | `25 20 15 15 10 10 5`, caps `5 5 365 5`                                                                   |
| `decisionRecords.metrics.impact.weights`                                     | Points for each factor; they must add up to 100                                                                                                                                                                            | `25 20 15 15 10 10 5`                                                                                     |
| `decisionRecords.metrics.impact.weights.reach`                               | Points of 100 for reach                                                                                                                                                                                                    | `25`                                                                                                      |
| `decisionRecords.metrics.impact.weights.adoption`                            | Points of 100 for adoption                                                                                                                                                                                                 | `20`                                                                                                      |
| `decisionRecords.metrics.impact.weights.implementation`                      | Points of 100 for implementation                                                                                                                                                                                           | `15`                                                                                                      |
| `decisionRecords.metrics.impact.weights.durability`                          | Points of 100 for durability                                                                                                                                                                                               | `15`                                                                                                      |
| `decisionRecords.metrics.impact.weights.engagement`                          | Points of 100 for engagement                                                                                                                                                                                               | `10`                                                                                                      |
| `decisionRecords.metrics.impact.weights.timeliness`                          | Points of 100 for timeliness                                                                                                                                                                                               | `10`                                                                                                      |
| `decisionRecords.metrics.impact.weights.reviewed`                            | Points of 100 for reviewed                                                                                                                                                                                                 | `5`                                                                                                       |
| `decisionRecords.metrics.impact.reachCap`                                    | Things it decides for plus records that refer to it, for full reach points                                                                                                                                                 | `5`                                                                                                       |
| `decisionRecords.metrics.impact.adoptionCap`                                 | Records that link to it, for full adoption points                                                                                                                                                                          | `5`                                                                                                       |
| `decisionRecords.metrics.impact.durabilityDays`                              | Days a decision stands for full durability points                                                                                                                                                                          | `365`                                                                                                     |
| `decisionRecords.metrics.impact.engagementCap`                               | People taking part for full engagement points                                                                                                                                                                              | `5`                                                                                                       |
| `decisionRecords.metrics.impact.factors`                                     | Your own name (`label`) and sentence (`detail`) for each impact factor, by factor name. See [your own wording](#your-own-wording-for-scores-and-notes)                                                                     | built in                                                                                                  |
| `decisionRecords.metrics.attention`                                          | The "Fix these first" lists on the Dashboard and the Attention tab: `rank`, `weights`, `thresholds`, `rules` and `checks`. Every key is optional                                                                           | `checks`, the defaults below                                                                              |
| `decisionRecords.metrics.attention.rank`                                     | How a list is ranked when the request names none: `checks` (most failing checks), `score` (lowest score) or `rules` (the rule order below)                                                                                 | `checks`                                                                                                  |
| `decisionRecords.metrics.attention.weights`                                  | What each failing repository check takes off a component's or service's score of 100, from 0 to 100                                                                                                                        | `30 20 15 15 10 10`                                                                                       |
| `decisionRecords.metrics.attention.weights.ciFailing`                        | Points taken off when the latest build on the default branch fails                                                                                                                                                         | `30`                                                                                                      |
| `decisionRecords.metrics.attention.weights.slowFirstReview`                  | Points taken off when the median time to a first review is over the limit                                                                                                                                                  | `20`                                                                                                      |
| `decisionRecords.metrics.attention.weights.mergedWithoutReview`              | Points taken off when too many merges had no review                                                                                                                                                                        | `15`                                                                                                      |
| `decisionRecords.metrics.attention.weights.lowBusFactor`                     | Points taken off when too few people made half the commits                                                                                                                                                                 | `15`                                                                                                      |
| `decisionRecords.metrics.attention.weights.staleBranches`                    | Points taken off when there are more stale branches than allowed                                                                                                                                                           | `10`                                                                                                      |
| `decisionRecords.metrics.attention.weights.noRecentRelease`                  | Points taken off when the last release is too old                                                                                                                                                                          | `10`                                                                                                      |
| `decisionRecords.metrics.attention.thresholds`                               | When each repository check fires: `reviewSlaHours`, `maxMergedWithoutReviewPercent`, `minBusFactor`, `maxStaleBranches`, `maxDaysSinceRelease`                                                                             | `24 20 2 0 180`                                                                                           |
| `decisionRecords.metrics.attention.thresholds.reviewSlaHours`                | Median hours to a first review above which a repository fails the check                                                                                                                                                    | `24`                                                                                                      |
| `decisionRecords.metrics.attention.thresholds.maxMergedWithoutReviewPercent` | Percent of merges without a review above which a repository fails the check                                                                                                                                                | `20`                                                                                                      |
| `decisionRecords.metrics.attention.thresholds.minBusFactor`                  | The fewest people who must have made half the commits                                                                                                                                                                      | `2`                                                                                                       |
| `decisionRecords.metrics.attention.thresholds.maxStaleBranches`              | Stale branches allowed before a repository fails the check                                                                                                                                                                 | `0`                                                                                                       |
| `decisionRecords.metrics.attention.thresholds.maxDaysSinceRelease`           | Days since the last release above which a repository fails the check                                                                                                                                                       | `180`                                                                                                     |
| `decisionRecords.metrics.attention.rules`                                    | The order of the rules of `rank=rules`, per kind: `adr`, `rfc`, `component`, `service`                                                                                                                                     | the lists below                                                                                           |
| `decisionRecords.metrics.attention.rules.adr`                                | Health check names, first rule first                                                                                                                                                                                       | `review-overdue`, `stale-open`, `merged-without-review`, `completeness`, `missing-owner`                  |
| `decisionRecords.metrics.attention.rules.rfc`                                | Health check names, first rule first                                                                                                                                                                                       | the same as `adr`                                                                                         |
| `decisionRecords.metrics.attention.rules.component`                          | Repository check names, first rule first                                                                                                                                                                                   | `ciFailing`, `mergedWithoutReview`, `slowFirstReview`, `lowBusFactor`, `staleBranches`, `noRecentRelease` |
| `decisionRecords.metrics.attention.rules.service`                            | Repository check names, first rule first                                                                                                                                                                                   | the same as `component`                                                                                   |
| `decisionRecords.metrics.attention.checks`                                   | Replaces the name (`label`) or the sentence (`detail`) of a repository check, by check name                                                                                                                                | the built-in wording                                                                                      |
| `decisionRecords.metrics.checks`                                             | Your own name and sentence for each health check, by check name. See [your own wording](#your-own-wording-for-scores-and-notes)                                                                                            | built in                                                                                                  |
| `decisionRecords.tables`                                                     | How a table starts, by table id. See [how tables start](#how-tables-start)                                                                                                                                                 | none                                                                                                      |
| `decisionRecords.tables.<table>.defaultSort`                                 | The column a table is sorted by until the reader sorts it, as `column: <column id>` and `descending: true` or `false`                                                                                                      | none                                                                                                      |
| `decisionRecords.tables.<table>.hide`                                        | A list of column ids to leave out of a table. The first column is always shown                                                                                                                                             | none                                                                                                      |
| `decisionRecords.metrics.pages`                                              | Your own wording for the paragraphs on the Quality page and the record page, set one by one below                                                                                                                          | built in                                                                                                  |
| `decisionRecords.metrics.pages.compliance`                                   | Your own paragraph under the heading "Template compliance" on the Quality page                                                                                                                                             | built in                                                                                                  |
| `decisionRecords.metrics.pages.sla`                                          | Your own paragraph under the heading "Review waits" on the Quality page                                                                                                                                                    | built in                                                                                                  |
| `decisionRecords.metrics.pages.links`                                        | Your own paragraph under the heading "Links between records" on the Quality page                                                                                                                                           | built in                                                                                                  |
| `decisionRecords.metrics.pages.impact`                                       | Your own paragraph under the heading "Impact" on the Quality page                                                                                                                                                          | built in                                                                                                  |
| `decisionRecords.metrics.pages.beforeAfter`                                  | Your own caution under "Before and after" on a record page                                                                                                                                                                 | built in                                                                                                  |
| `decisionRecords.metrics.actions`                                            | The label or detail of a call to action, by finding code (`NO_STATUS`, `MISSING_REQUIRED_SECTION`, ...), `SLA_AT_RISK`, `SLA_BREACHED`, `ORPHAN`, `UNIMPLEMENTED` or `BROKEN_LINK`                                         | built in                                                                                                  |
| `decisionRecords.metrics.weights`                                            | Groups the points taken off a record's 100 for each problem                                                                                                                                                                |                                                                                                           |

#### Your own wording for scores and notes

Every name and sentence the score pages show can be replaced, so a company can use its own words, or another language. Anything
you leave out keeps the built-in wording.

```yaml
decisionRecords:
  metrics:
    impact:
      factors:
        durability:
          label: Staying power
          detail: 'Standing for {days} days. The top score is at {cap} days.'
        reviewed:
          detail: 'Approved before it was merged.'
          detailNotMet: 'Merged without an approval.'
    checks:
      missing-owner:
        label: Nobody answers for it
        detail: 'Add an owner so someone can be asked.'
    pages:
      impact: 'A rough guide to which decisions have mattered most.'
```

- A sentence can use **placeholders** in curly brackets. The plugin fills them in. A placeholder it does not know is left as
  you wrote it, so a typo shows on the page.
- **Impact factors** (`reach`, `adoption`, `implementation`, `durability`, `engagement`, `timeliness`, `reviewed`):
  `detail` can use `{things}`, `{referrers}`, `{people}`, `{days}`, `{limit}` and `{cap}`, as the factor offers.
  `implementation`, `timeliness` and `reviewed` are met or not, so they also take `detailNotMet`, the sentence used when
  they are not met.
- **Health checks** (`completeness`, `stale-open`, `review-overdue`, `missing-owner`, `broken-links`,
  `superseded-without-successor`, `numbering`, `parse-error`, `no-decision-for`, `merged-without-review`,
  `publish-failed`, `diagram-alt`, `unknown-status`): `detail` can use `{percent}`, `{days}`, `{date}`, `{count}` and
  `{number}`, as the check offers. A check that passed always says "OK".
- **Quality page paragraphs**: `compliance` can use `{minCompleteness}`.
- A name that does not exist, a label longer than 80 characters, a sentence longer than 300 (600 for a page paragraph), or a
  sentence left empty stops Backstage at startup with a message naming the setting. The text is shown as plain text.

Each weight is a number from 0 to 100. Leave one out to use its default.

| Setting                                                      | Problem it charges for                            | Default |
| ------------------------------------------------------------ | ------------------------------------------------- | ------- |
| `decisionRecords.metrics.weights.incompleteSections`         | Sections missing (times how much is missing)      | `25`    |
| `decisionRecords.metrics.weights.staleOpen`                  | A proposal with no activity for too long          | `15`    |
| `decisionRecords.metrics.weights.reviewOverdue`              | An accepted record past its review date           | `10`    |
| `decisionRecords.metrics.weights.missingOwner`               | No owner, or an owner that cannot be found        | `10`    |
| `decisionRecords.metrics.weights.brokenLink`                 | A broken link (each, up to 15)                    | `5`     |
| `decisionRecords.metrics.weights.supersededWithoutSuccessor` | Superseded, with no record that replaces it       | `10`    |
| `decisionRecords.metrics.weights.numberingIssue`             | Number used twice, or missing                     | `5`     |
| `decisionRecords.metrics.weights.parseError`                 | The file cannot be read                           | `20`    |
| `decisionRecords.metrics.weights.noDecisionFor`              | The record does not say what it is about          | `5`     |
| `decisionRecords.metrics.weights.mergedWithoutReview`        | Merged without a review                           | `10`    |
| `decisionRecords.metrics.weights.publishFailed`              | Publishing the record failed                      | `5`     |
| `decisionRecords.metrics.weights.diagramNoAlt`               | A diagram has no text description (each, up to 6) | `2`     |
| `decisionRecords.metrics.weights.unknownStatusOrLifecycle`   | A status or lifecycle that is not known           | `5`     |

### Which repositories belong to which unit (`decisionRecords.orgRules`)

| Setting                    | What it does                                                                                                                                                                                                             | Default |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------- |
| `decisionRecords.orgRules` | A list of rules. Each has a `unit` (an id from the organisation tree), a `kind` (`central-path`, `github-topic`, `gitlab-group`, `bitbucket-project` or `azure-project`), a `value` to match, and an optional `priority` | none    |

```yaml
decisionRecords:
  orgRules:
    - { unit: payments, kind: github-topic, value: payments }
    - {
        unit: platform,
        kind: central-path,
        value: decisions/platform,
        priority: 10,
      }
```

### Publishing to Confluence (`decisionRecords.publishers`)

Needs the optional [Confluence module](https://github.com/gautampachnanda101/backstage-plugins/blob/main/plugins/decision-records-backend-module-confluence/README.md) next to the decision-records backend. Records are mirrored to Confluence Cloud; git stays the source of truth. Nothing is sent until someone asks, or a unit or repository has `mode: auto`.

Publish with the backend API, as a user who may publish (`record.publish`):

| Call                                                                                               | What it does                                                                                |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `GET /api/decision-records/publish/targets`                                                        | The publishers, their spaces, and where each org unit's records would go                    |
| `POST /api/decision-records/publish/confluence` with `{"orgs":[{"org":"payments","space":"PAY"}]}` | Publish the records of those units and their descendants; leave out `orgs` for every record |
| `POST /api/decision-records/records/adr/default/<name>/publish/confluence`                         | Publish one record                                                                          |

A record of a private repository, or of one whose visibility is unknown, is not published unless you turn it on:

```yaml
decisionRecords:
  publishers:
    confluence:
      privateRepos:
        publish: true
        access: groups # restrict each page to these Confluence groups
        groups: [engineering]
      orgs:
        payments: { readGroups: [payments-team] }
```

When a record or a diagram fails, the others carry on. The backend log names the record or file and the cause, never the file's content; search it for `Publishing adr:` or `Skipping`.

With `access: space` no page restriction is added, so everyone who can read the space can read those pages. The groups are the ones you name: they are not copied from the repository's GitHub teams. An org unit can turn publishing off for itself with `confluence.allowPrivate: false`. Turning the setting off later, or changing the groups, does not change pages already published; edit or remove those in Confluence. A change of a repository's visibility is picked up when the repository next changes.

| Setting                                                               | What it does                                                                                                                                | Default                                      |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| `decisionRecords.publishers`                                          | Groups publisher settings                                                                                                                   |                                              |
| `decisionRecords.publishers.confluence`                               | Groups the Confluence settings                                                                                                              |                                              |
| `decisionRecords.publishers.confluence.type`                          | `confluence` on each further instance. Every setting here applies to each instance under its own id                                         | the id                                       |
| `decisionRecords.publishers.confluence.units`                         | The org units this instance alone publishes, with the units below them                                                                      | those no instance lists                      |
| `decisionRecords.publishers.confluence.enabled`                       | Turn publishing on                                                                                                                          | `false`                                      |
| `decisionRecords.publishers.confluence.mode`                          | `auto` or `manual`                                                                                                                          | `manual`                                     |
| `decisionRecords.publishers.confluence.allowedSpaces`                 | The only Confluence spaces records may go to                                                                                                | none                                         |
| `decisionRecords.publishers.confluence.defaultSpace`                  | The space used when none is chosen                                                                                                          | none                                         |
| `decisionRecords.publishers.confluence.baseUrl`                       | Address of Confluence, for example `https://acme.atlassian.net/wiki`                                                                        | required                                     |
| `decisionRecords.publishers.confluence.deployment`                    | `cloud`. `datacenter` is not supported yet and stops the backend                                                                            | `cloud`                                      |
| `decisionRecords.publishers.confluence.auth`                          | Groups the credentials                                                                                                                      |                                              |
| `decisionRecords.publishers.confluence.auth.cloud`                    | How the service account signs in to Atlassian Cloud: `email` and `apiToken`, or `oauth`                                                     | required                                     |
| `decisionRecords.publishers.confluence.auth.cloud.cloudId`            | The site's cloud id, from `https://your-site.atlassian.net/_edge/tenant_info`. Needed for `oauth` and for a scoped API token                | none                                         |
| `decisionRecords.publishers.confluence.auth.cloud.email`              | The service account's email, with `apiToken`                                                                                                | none                                         |
| `decisionRecords.publishers.confluence.auth.cloud.apiToken`           | Its API token. A secret                                                                                                                     | none                                         |
| `decisionRecords.publishers.confluence.auth.cloud.oauth`              | An OAuth 2.0 client credentials credential, instead of `email` and `apiToken`                                                               | none                                         |
| `decisionRecords.publishers.confluence.auth.cloud.oauth.clientId`     | The credential's client id                                                                                                                  | required                                     |
| `decisionRecords.publishers.confluence.auth.cloud.oauth.clientSecret` | The credential's client secret. A secret                                                                                                    | required                                     |
| `decisionRecords.publishers.confluence.auth.datacenter`               | Reserved for Data Center, which is not supported yet                                                                                        | none                                         |
| `decisionRecords.publishers.confluence.auth.datacenter.pat`           | A personal access token. A secret                                                                                                           | none                                         |
| `decisionRecords.publishers.confluence.privateRepos`                  | Records of private repositories                                                                                                             | off                                          |
| `decisionRecords.publishers.confluence.privateRepos.publish`          | Publish them                                                                                                                                | `false`                                      |
| `decisionRecords.publishers.confluence.privateRepos.access`           | Who may read them: `groups` or `space`                                                                                                      | `groups`                                     |
| `decisionRecords.publishers.confluence.privateRepos.groups`           | Confluence groups that may read them, when the org unit names none                                                                          | none                                         |
| `decisionRecords.publishers.confluence.orgs.<unit>.readGroups`        | The groups that may read this unit's private records                                                                                        | `privateRepos.groups`                        |
| `decisionRecords.publishers.confluence.schedule`                      | When `auto` mode runs: a Backstage schedule (cron or frequency)                                                                             | every 10 minutes                             |
| `decisionRecords.publishers.confluence.labels`                        | Labels put on every page                                                                                                                    | `architecture-decision`, `backstage-managed` |
| `decisionRecords.publishers.confluence.pageTree`                      | Where a page goes under the space: `{org}`, `{subOrg}`, `{team}`, `{repo}` (empty for a shared repository), `{kind}`                        | `{org}/{subOrg}/{team}/{repo}`               |
| `decisionRecords.publishers.confluence.titlePattern`                  | A page title: `{unit}` (the owning unit, only for a shared repository), `{KIND}`, `{kind}`, `{number}`, `{title}`                           | `{unit}-{KIND}-{number} {title}`             |
| `decisionRecords.publishers.confluence.numberWidth`                   | Digits a record number is padded to, so pages sort in number order                                                                          | `4`                                          |
| `decisionRecords.publishers.confluence.onDrift`                       | When a page was edited in Confluence: `overwrite-and-audit` or `stop`                                                                       | `overwrite-and-audit`                        |
| `decisionRecords.publishers.confluence.lockEdits`                     | Only the service account may edit the pages                                                                                                 | `false`                                      |
| `decisionRecords.publishers.confluence.orgs`                          | Where each org unit's records go: the two keys below, by unit id                                                                            | none                                         |
| `decisionRecords.publishers.confluence.orgs.<unit>.space`             | The space for an org unit and the units below it; one of `allowedSpaces`                                                                    | `defaultSpace`                               |
| `decisionRecords.publishers.confluence.orgs.<unit>.parentPageId`      | The page to publish the unit under: the number after `/pages/` in its address                                                               | the space home page                          |
| `decisionRecords.publishers.confluence.diagramMacros`                 | Diagram types an installed Confluence app draws, by type                                                                                    | none                                         |
| `decisionRecords.publishers.confluence.diagramMacros.<type>.name`     | Have an installed Confluence app draw this diagram type (`mermaid`, `plantuml`, ...): the app macro's name. Its `parameters` can be set too | not set: an image is attached                |
| `decisionRecords.diagrams`                                            | How diagrams are drawn: the two keys below                                                                                                  | none                                         |
| `decisionRecords.diagrams.renderers`                                  | The servers that draw diagrams, each `{ id: kroki \| plantuml, url }`, run by you; needs the diagram renderer module                        | none: diagrams are published as source       |
| `decisionRecords.diagrams.allowPublicRenderer`                        | Allow a public server such as kroki.io, which receives your diagram source                                                                  | `false`                                      |
| `decisionRecords.publishers.confluence.backstageUrl`                  | Where readers reach Backstage, for the link on each page; after a change, publish again to update the pages                                 | `app.baseUrl`                                |
| `decisionRecords.publishers.confluence.useDrawioMacro`                | Use the draw.io macro for diagrams                                                                                                          | `false`                                      |
| `decisionRecords.publishers.confluence.concurrency`                   | Records published at once (1 to 10)                                                                                                         | `2`                                          |

### Opening pull requests (`decisionRecords.authoring`)

When someone proposes a decision, Backstage opens a pull request. It uses the person's own GitHub token when they have
signed in with GitHub, so their own access to the repository decides whether they can propose. A **dedicated GitHub
App** is optional and meant for organisations that want one: it opens the pull request when the person has no GitHub
token. It is never the App that Backstage reads with. Give the App exactly one of `privateKey`, `privateKeyFile` or
`signer`.

"Propose a decision" is switched off, with the reason beside it, when the credential that would be used cannot write
to the repository: the person's token has only read access, the App is not installed or is read-only, or there is
neither a GitHub sign-in nor an App. Reading never needs write access.

| Setting                                               | What it does                                                                    | Default   |
| ----------------------------------------------------- | ------------------------------------------------------------------------------- | --------- |
| `decisionRecords.authoring`                           | Groups the settings for opening pull requests                                   |           |
| `decisionRecords.authoring.github`                    | Groups the GitHub settings                                                      |           |
| `decisionRecords.authoring.github.app`                | The dedicated App that opens pull requests                                      | none      |
| `decisionRecords.authoring.github.app.appId`          | The App's ID, from its GitHub settings page                                     | required  |
| `decisionRecords.authoring.github.app.installationId` | Which installation to use. Found from the repository when it is not set         | found     |
| `decisionRecords.authoring.github.app.privateKey`     | The App's private key as text. A secret                                         | none      |
| `decisionRecords.authoring.github.app.privateKeyFile` | A file that holds the private key, such as a mounted secret                     | none      |
| `decisionRecords.authoring.github.app.signer`         | Keep the key in a vault and let the vault sign. The key never reaches Backstage | none      |
| `decisionRecords.authoring.github.app.signer.type`    | The kind of vault. Only `vault-transit` (HashiCorp Vault) for now               | required  |
| `decisionRecords.authoring.github.app.signer.address` | Where Vault is, such as `https://vault.example.com:8200`                        | required  |
| `decisionRecords.authoring.github.app.signer.keyName` | The name of the Transit key that holds the App's private key                    | required  |
| `decisionRecords.authoring.github.app.signer.mount`   | Where the Transit engine is mounted                                             | `transit` |
| `decisionRecords.authoring.github.app.signer.token`   | A Vault token that may only sign with that key. A secret                        | required  |

### Repository facts (`techInsights.repositoryInsights`)

The catalog module reads each repository that a Component points to and keeps its facts (pull request flow, builds, branches, who commits, the files that change most) on a `repository-insights` resource. Nothing here names a person. It uses the same GitHub access as the rest of the plugin, and reads an unchanged repository again only after `refreshHours`. Coverage and the quality gate come from SonarQube or Codecov only when you configure `quality`; a Component can name its SonarQube project with the `sonarqube.org/project-key` annotation, and otherwise it is `owner_name`. Codecov has no gate, so only coverage is read.

| Setting                                           | What it does                                                                                         | Default  |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | -------- |
| `techInsights`                                    | Groups settings shared with Tech Insights                                                            |          |
| `techInsights.repositoryInsights`                 | Groups the repository fact settings                                                                  |          |
| `techInsights.repositoryInsights.enabled`         | `false` stops reading repositories and writing facts                                                 | `true`   |
| `techInsights.repositoryInsights.windowDays`      | Days of history the facts cover, 7 to 365                                                            | `90`     |
| `techInsights.repositoryInsights.staleBranchDays` | Days without a commit before a branch counts as stale, 1 to 365                                      | `30`     |
| `techInsights.repositoryInsights.hotspotCount`    | How many files to keep in the list of files that change most, 1 to 50                                | `10`     |
| `techInsights.repositoryInsights.maxRepositories` | The most repositories one run reads, 1 to 1000                                                       | `200`    |
| `techInsights.repositoryInsights.refreshHours`    | An unchanged repository is read again after this many hours, 1 to 168                                | `24`     |
| `techInsights.repositoryInsights.concurrency`     | Repositories read at the same time, 1 to 16                                                          | `4`      |
| `techInsights.repositoryInsights.quality`         | Groups the optional reader of coverage and the quality gate. Off unless you set all three keys below | off      |
| `techInsights.repositoryInsights.quality.kind`    | `sonarqube` or `codecov`                                                                             | required |
| `techInsights.repositoryInsights.quality.url`     | The base URL of that service                                                                         | required |
| `techInsights.repositoryInsights.quality.token`   | An access token that may only read. A secret. It is never logged or returned                         | required |

### Trying things out on your computer (`decisionRecords.dev`)

For trying only. Backstage **ignores** these settings when it runs in production.

| Setting                                     | What it does                                                                                                          | Default            |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------ |
| `decisionRecords.dev`                       | Groups development settings                                                                                           |                    |
| `decisionRecords.dev.localRepos`            | Groups the local folder settings                                                                                      |                    |
| `decisionRecords.dev.localRepos.enabled`    | Read repositories from folders instead of GitHub                                                                      | `false`            |
| `decisionRecords.dev.localRepos.root`       | The folder that holds `owner/name` folders, one per repository. Relative to `packages/backend`                        | `./fixtures/repos` |
| `decisionRecords.dev.localRepos.outDir`     | Where a "proposed" pull request is written as files, instead of going to GitHub                                       | `./fixtures/out`   |
| `decisionRecords.dev.localRepos.hostAlias`  | The host name the folders pretend to be on, such as `github.com`                                                      | `github.com`       |
| `decisionRecords.dev.localRepos.visibility` | How the checkouts count when publishing: `public`, `internal` or `private`                                            | `private`          |
| `decisionRecords.dev.localRepos.live`       | `owner/name` repositories that are read from GitHub even though `enabled` is true. The others still come from folders | none               |

### How tables start

Every table on the Decisions pages can be sorted and searched by the reader. You can also choose how a table
starts: which column it is sorted by, and which columns it leaves out. A table that you do not mention looks as it
always did. A table or column name that does not exist is ignored, so a typo does nothing.

```yaml
decisionRecords:
  tables:
    impact:
      defaultSort: { column: score, descending: true }
      hide: [band]
    review-waits:
      defaultSort: { column: waited, descending: true }
```

| Table id                 | Where      | Column ids, first to last                                                          |
| ------------------------ | ---------- | ---------------------------------------------------------------------------------- |
| `compliance-by-template` | Quality    | `template`, `total`, `ok`, `pct`                                                   |
| `non-compliant`          | Quality    | `record`, `template`, `complete`, `missing`, `todo`                                |
| `review-waits`           | Quality    | `pr`, `status`, `waited`, `todo`                                                   |
| `links`                  | Quality    | `record`, `kind`, `out`, `in`, `chain`, `problems`, `todo`                         |
| `impact`                 | Quality    | `record`, `score`, `band`, `why`                                                   |
| `engagement-records`     | Engagement | `record`, `comments`, `reviewers`, `approvals`, `participants`, `first`, `threads` |
| `top-contributors`       | Engagement | `person`, `comments`, `reviews`, `approvals`, `records`                            |
| `health-records`         | Health     | `record`, `kind`, `health`, `wrong`                                                |
| `health-checks`          | Health     | `check`, `looks`, `max`                                                            |
| `scm-usage`              | Health     | `host`, `calls`, `failed`, `retries`, `limited`, `circuit`, `left`                 |
| `adoption`               | Adoption   | `org`, `records`, `coverage`, `median`, `cpr`, `mwr`, `health`                     |
| `cross-org-links`        | Adoption   | `from`, `to`, `links`                                                              |
| `dashboard-orgs`         | Dashboard  | `org`, `records`, `coverage`, `health`                                             |

## The organisation tree (`orgUnits`)

| Setting          | What it does                                                                                                                                                                                                                  | Default |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| `orgUnits`       | Groups the organisation settings                                                                                                                                                                                              |         |
| `orgUnits.units` | A list of units. Each has an `id`, a `name`, a `type` (`org`, `sub-org` or `team`) and, for all but the top, a `parent` that is another unit's id. Units set here win over units made in the page, and cannot be edited there | none    |

```yaml
orgUnits:
  units:
    - { id: acme, name: Acme, type: org }
    - { id: payments, name: Payments, type: team, parent: acme }
```

## Cryptography (`cbom`)

The `cbom` plugin works without any setting. See [see your cryptography](use.md#see-your-cryptography).

| Setting                      | What it does                                                                                                    | Default                    |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------- | -------------------------- |
| `cbom`                       | Groups the cryptography settings                                                                                |                            |
| `cbom.defaultPath`           | The file looked for beside a component's source when the component names none                                   | `./cbom.json`              |
| `cbom.schedule`              | When the files are read                                                                                         | every 30 minutes           |
| `cbom.schedule.frequency`    | How often: `cbom.schedule.frequency.minutes`, `cbom.schedule.frequency.hours` or `cbom.schedule.frequency.cron` | 30 minutes                 |
| `cbom.schedule.timeout`      | How long one run may take: `cbom.schedule.timeout.minutes` or `cbom.schedule.timeout.hours`                     | 10 minutes                 |
| `cbom.schedule.initialDelay` | The wait after startup before the first run, in `cbom.schedule.initialDelay.seconds`                            | 15 seconds                 |
| `cbom.maxBytes`              | A larger file is not read                                                                                       | 5 MiB                      |
| `cbom.statuses`              | Your own statuses (`id`, `label`, `rank`; lower is worse). Must keep `not-assessed`                             | the four built-in statuses |
| `cbom.rules`                 | Your own rules; the first that matches an asset gives its status                                                | the built-in rules         |
| `cbom.decisions`             | Decisions for assets that no record names: `names`, `record` and, to narrow it, `components`                    | none                       |
| `cbom.expiryWindowDays`      | Certificates that expire within this many days are reported                                                     | 60                         |

A status can set `flagged: true`, which means an asset with it wants a decision. A rule can carry an `id`, a `why`
and a `replacement`, shown on the asset. A rule names a `status` and any of `names`, `assetTypes`, `primitives`, `modes`, `maxQuantumLevel` and `versionBelow`.
An asset must meet every condition the rule names:

```yaml
cbom:
  rules:
    - status: deprecated
      names: [MD5, SHA-1]
    - status: deprecated
      names: [TLS]
      versionBelow: '1.2'
```

## Architecture pictures (`topologue`)

The `topologue` plugin works without any setting. It reads the pictures that [Topologue](https://github.com/gautampachnanda101/topologue)
exported and you committed: it never runs `topo`. Run `topo uuid` in the workspace once, commit the change, and
export the backstage format so each entity carries `topologue.dev/workspace`. To say where the export is, add
`topologue.dev/location` to the entity: a folder or a `manifest.json`, as a URL or as a path below its source location.

| Setting                                  | What it does                                                                                                                                        | Default               |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| `topologue`                              | Groups the architecture picture settings                                                                                                            |                       |
| `topologue.schedule`                     | When the manifests are read                                                                                                                         | every 30 minutes      |
| `topologue.schedule.frequency`           | How often: `topologue.schedule.frequency.minutes`, `topologue.schedule.frequency.hours` or `topologue.schedule.frequency.cron`                      | 30 minutes            |
| `topologue.schedule.timeout`             | How long one run may take: `topologue.schedule.timeout.minutes` or `topologue.schedule.timeout.hours`                                               | 10 minutes            |
| `topologue.schedule.initialDelay`        | The wait after startup before the first run, in `topologue.schedule.initialDelay.seconds`                                                           | 15 seconds            |
| `topologue.maxManifestBytes`             | A larger manifest is not read                                                                                                                       | 2 MiB                 |
| `topologue.maxFileBytes`                 | A larger picture or source file is not read                                                                                                         | 5 MiB                 |
| `topologue.sourceCacheSeconds`           | How long the answer to "is the export out of date" is kept                                                                                          | 300                   |
| `topologue.maxEntities`                  | How many entities one picture of a System or a Domain holds; the rest are counted, not drawn                                                        | 300                   |
| `topologue.library`                      | The package, or the module path, that draws a workspace from text. Optional: without it the Catalog diagram tab gives the text                      | @gpachnanda/topologue |
| `topologue.search`                       | Groups the search module settings; used only when the search module is added                                                                        |                       |
| `topologue.search.schedule`              | When workspaces and elements are indexed                                                                                                            | every 30 minutes      |
| `topologue.search.schedule.frequency`    | How often: `topologue.search.schedule.frequency.minutes`, `topologue.search.schedule.frequency.hours` or `topologue.search.schedule.frequency.cron` | 30 minutes            |
| `topologue.search.schedule.timeout`      | How long one run may take: `topologue.search.schedule.timeout.minutes` or `topologue.search.schedule.timeout.hours`                                 | 15 minutes            |
| `topologue.search.schedule.initialDelay` | The wait after startup before the first run, in `topologue.search.schedule.initialDelay.seconds`                                                    | 30 seconds            |

## Other Backstage settings these plugins rely on

These are not ours, but you need them:

| Setting               | Why                                                                                 |
| --------------------- | ----------------------------------------------------------------------------------- |
| `app.packages`        | Set it to `all` so installed pages appear                                           |
| `catalog.rules`       | Must allow the kinds `ADR` and `RFC` (and `Group` if you use organisation units)    |
| `integrations.github` | How Backstage logs in to GitHub. See [connect your repositories](connect-github.md) |
