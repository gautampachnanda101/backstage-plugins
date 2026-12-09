# Use it

> **In short:** write a record as a Markdown file in a git repository, merge it, and it appears in Backstage
> within half an hour. Backstage shows each record, how healthy the set of records is, and which teams use
> them.

## Write a record

A record is a Markdown file in a folder that Backstage looks in. It looks in these folders by default, in
every repository it reads:

| Kind | Folders                                                                                    |
| ---- | ------------------------------------------------------------------------------------------ |
| ADR  | `docs/adr`, `doc/adr`, `docs/decisions`, `docs/architecture/decisions`, `adr`, `decisions` |
| RFC  | `rfcs`, `docs/rfcs`, `rfc`                                                                 |

Name the file with its number and a short title, such as `0007-use-postgresql.md`. Start it with a small
block of facts between two lines of three dashes, then write the record:

```md
---
status: accepted
date: '2026-01-15'
decision-makers: ['ana', 'ben']
decision-for: ['component:default/payments-api']
---

# Use PostgreSQL for the payments data

## Context and Problem Statement

Why we had to decide.

## Considered Options

- PostgreSQL
- MySQL

## Decision Outcome

What we chose, and why.
```

The facts you can give:

| Fact              | What it means                                                                           |
| ----------------- | --------------------------------------------------------------------------------------- |
| `status`          | Where the record is in its life. See [statuses](#statuses).                             |
| `date`            | The day it was decided                                                                  |
| `decision-makers` | Who decided                                                                             |
| `decision-for`    | What the decision is about: a Backstage entity such as `component:default/payments-api` |

The component's page then gets a card that shows the record. If you leave `date` out, Backstage uses the date from git
and says so on the page.

If a file does not read well, the record page lists what is wrong with it and how to fix it. It does not
disappear. Those messages can be reworded in your [settings](configure.md).

### Statuses

Each kind has a set of statuses it moves through.

| Kind | Statuses                                                                        |
| ---- | ------------------------------------------------------------------------------- |
| ADR  | proposed, accepted, rejected, deprecated, superseded                            |
| RFC  | draft, review, final comment period, accepted, rejected, withdrawn, implemented |

Some everyday words are understood as well. "In review" or "open" counts as a proposal. You can use
different statuses of your own: see `decisionRecords.lifecycles` in the [settings reference](configure.md).

### Tell Backstage who owns the records

Add a file called `.backstage/decisions.yaml` to the repository:

```yaml
owner: group:default/payments
```

`owner` is the team that answers for the records. Records with no owner count against the health score.

If you keep all records in one central architecture repository, the same file can say which folder belongs to
which team:

```yaml
location: central
records:
  - id: payments
    kind: ADR
    path: decisions/payments
    owner: group:default/payments
    tags: [payments]
  - id: platform-rfcs
    kind: RFC
    path: rfcs
    owner: group:default/platform
```

## Read them in Backstage

**Decisions** in the sidebar has seven pages.

- **Explore** lists every record, with ways to filter and search the list.
- **Dashboard** shows the totals: how many records there are, and how many are still proposals or already
  decided.
- **Health** gives each record a score out of 100 and says why it lost points.
- **Adoption** shows how much each unit of your organisation uses records.
- **Engagement** shows who reviewed and commented on records, and how long the first review took.
- **Quality** shows whether records follow their template, how long reviews wait, and which records link to or affect others.
- **Repository insights** shows how pull requests, builds and ownership look in the repositories of your components.

Click a record to open it. The record page shows:

- the facts: status, owner, date, and what it is about. "Decided on" says whether the date came from the record
  or from git;
- its **health**, with the reasons;
- the document itself, with diagrams;
- its **activity** in git: commits, pull requests, review comments and open discussions;
- how it **relates** to other records and to components, as a picture and as a list.

Every picture has a list or a table that says the same thing, so the pages work with a screen reader and a
keyboard.

### What the health score means

Every record starts at 100. Each problem takes points off. For example:

| Problem                                    | Points off (default) |
| ------------------------------------------ | -------------------- |
| The file cannot be read properly           | 20                   |
| Sections are missing                       | up to 25             |
| A proposal has had no activity for 30 days | 15                   |
| An accepted record is past its review date | 10                   |
| The record has no owner                    | 10                   |
| Merged without a review                    | 10                   |
| Superseded, but no successor named         | 10                   |
| A broken link                              | 5 each, up to 15     |
| The number is used twice, or is missing    | 5                    |
| A diagram has no text description          | 2 each, up to 6      |

You can change every weight, and the number of idle days. See `decisionRecords.metrics` in the
[settings reference](configure.md).

### Repository insights

The page has two parts, and every chart has a table that says the same thing.

- **Compare repositories** puts the CI pass rate and the commits per week of every repository side by side, with a table of open pull
  requests, pull requests merged per week, stale and unmerged branches, and the bus factor. These are the latest figures of each
  repository. They are not trends over time.
- **One repository**: pick a repository to see its pull request lead time split into waiting for a first review, review and
  waiting to merge, its **bus factor** (the fewest people who wrote half of the commits), and its **hotspots**: the files that
  changed most in the newest commits. File size stands in for complexity.

A figure that cannot be worked out, for example the CI pass rate of a repository with no builds, says "not enough data" instead of a
number. The page names no people: authors are counted, never listed.

The facts come from the catalog. The catalog module reads each repository of your components through your source control
integration and writes one `repository-insights` Resource per component. Until it has done that, the page says no facts exist yet.
How often it reads, how many repositories, and the thresholds are in the `techInsights.repositoryInsights` section of the
[settings reference](configure.md).

### Home page widgets

The plugin adds two widgets you can put on the home page: **DecisionHealth** (the overall picture) and
**OpenProposals** (what is waiting for a decision). Use the home page's customise option to add them.

## The organisation tree

Open **Organisations** in the sidebar. The tree has three levels: an **org**, **sub-orgs** inside it, and
**teams** inside those. Records are rolled up along the tree, so you can ask "how are the decisions in Fintech?"
and not only "in Payments?".

There are two ways to build it:

- **In the page.** People who have the `orgUnits.manage` permission can add, rename, move and delete units.
- **In your settings**, under `orgUnits.units`. Units set here always win over a unit with the same id made
  in the page, and cannot be edited in the page. Good for a tree you want to keep in git.

```yaml
orgUnits:
  units:
    - { id: acme, name: Acme, type: org }
    - { id: fintech, name: Fintech, type: sub-org, parent: acme }
    - { id: payments, name: Payments, type: team, parent: fintech }
```

To say which repositories belong to which unit, use `decisionRecords.orgRules` in your settings. See the
[settings reference](configure.md).

The tree is optional. Without the organisation plugins, every record counts for the whole company.

## Tech Insights (optional)

If you use Tech Insights, add `@gpachnanda/plugin-tech-insights-backend-module-decision-records`.
It gives Tech Insights facts about each record, such as how long it has waited, so you can build scorecards
and checks with them. It also gives each repository facts such as its bus factor and its pull request lead time, with four default
checks. Its own README shows the two lines to add.
