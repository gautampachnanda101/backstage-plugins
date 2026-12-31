# Use it

> **In short:** write down a decision as a short document in the same git repository as your code, merge it, and it
> shows up in Backstage within half an hour. Backstage then shows each decision, how well your decisions are
> kept, and which teams write them.

## The words used here

You do not need to know these before you start. Each one is explained again where it first matters.

| Word                  | What it means                                                                                                                                                      |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Record**            | One written decision. It is a text file.                                                                                                                           |
| **ADR**               | Architecture Decision Record. A record of a decision that has been made, or is about to be: "we will use PostgreSQL".                                              |
| **RFC**               | Request for Comments. A record of a proposal that people discuss before deciding: "should we move to Rust?".                                                       |
| **Git, repository**   | The place your team keeps its code and its history. A repository (or "repo") is one project in git.                                                                |
| **Pull request (PR)** | A proposed change that teammates review before it is merged into the main code. A new record usually arrives as a pull request, so the discussion is kept with it. |
| **Component**         | A thing your team builds and runs, listed in the Backstage catalog: a service, a website, a library.                                                               |
| **System, domain**    | Groups of components. A system is a set that work together (payments). A domain is a set of systems (commerce).                                                    |
| **Owner**             | The team that answers for a record or a component.                                                                                                                 |
| **Superseded**        | Replaced by a newer record. The old record stays, so you can see how thinking changed.                                                                             |
| **Template**          | The agreed layout of a record: which headings it has, in which order. For example the MADR template has "Context", "Considered Options" and "Decision Outcome".    |
| **Front matter**      | The few lines at the very top of a record file, between two lines of `---`. They hold facts about the record, such as its status and date.                         |
| **Backstage catalog** | The list of everything your company builds, kept by Backstage. Records are added to it.                                                                            |
| **Tech Insights**     | An optional Backstage add-on that shows scorecards: pass or fail checks about your components.                                                                     |

## Write a record

A record is a Markdown file (a text file with simple formatting) in a folder that Backstage looks in. By default it
looks in these folders of every repository it reads:

| Kind | Folders                                                                                    |
| ---- | ------------------------------------------------------------------------------------------ |
| ADR  | `docs/adr`, `doc/adr`, `docs/decisions`, `docs/architecture/decisions`, `adr`, `decisions` |
| RFC  | `rfcs`, `docs/rfcs`, `rfc`                                                                 |

Name the file with its number and a short title, such as `0007-use-postgresql.md`. Put the facts about the
record at the top, between two lines of three dashes (this is the front matter), then write the record:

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

| Fact              | What it means                                                                                                      |
| ----------------- | ------------------------------------------------------------------------------------------------------------------ |
| `status`          | Where the record is in its life, such as `proposed` or `accepted`. See [statuses](#statuses-and-categories).       |
| `date`            | The day it was decided. If you leave it out, Backstage uses the date from git and says so on the page.             |
| `decision-makers` | Who decided.                                                                                                       |
| `decision-for`    | What the decision is about: one or more things in the Backstage catalog, such as `component:default/payments-api`. |

The component's page in Backstage then gets a card that lists the record.

### If a record has a mistake

A record never disappears because of a mistake. Backstage still shows it, and its page lists what is wrong and how to
fix it. You can reword those messages in your [settings](configure.md).

### Statuses and categories

A record has two labels that sound alike. They do different jobs.

- **Status** is the word the record uses for where it is: `proposed`, `accepted`, `deprecated`, `draft`, `in review`.
  You write it in the record. Your team can add words of its own.
- **Category** is a small fixed group that every status belongs to. Backstage works it out for you. There are five:
  **open** (still being decided), **accepted**, **rejected**, **retired** (no longer applies) and **superseded**
  (replaced by a newer record).

Backstage uses the category for counting, colours and health checks, so the pages still make sense when two teams
use different words. A team that says "in review" and a team that says "draft" both end up in **open**.

| What the record says | Category   | Why                                   |
| -------------------- | ---------- | ------------------------------------- |
| `proposed`           | open       | Nobody has decided yet.               |
| `draft` (an RFC)     | open       | Still being written.                  |
| `in review`          | open       | Under discussion.                     |
| `accepted`           | accepted   | The decision stands.                  |
| `rejected`           | rejected   | The answer was no.                    |
| `deprecated`         | retired    | It once stood, and no longer applies. |
| `superseded`         | superseded | A newer record replaced it.           |

Sometimes the two match, as with `accepted`. That is only because the names are the same. Each kind has its own
list of statuses:

| Kind | Statuses                                                                        |
| ---- | ------------------------------------------------------------------------------- |
| ADR  | proposed, accepted, rejected, deprecated, superseded                            |
| RFC  | draft, review, final comment period, accepted, rejected, withdrawn, implemented |

Some everyday words are understood as well. "In review" or "open" counts as a proposal. To add statuses of your
own, or to say which category a word belongs to, see `decisionRecords.lifecycles` in the
[settings reference](configure.md).

### Tell Backstage who owns the records

Add a file called `.backstage/decisions.yaml` to the repository:

```yaml
owner: group:default/payments
```

`owner` is the team that answers for the records. Records with no owner lose points in the health score.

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

**Decisions** in the sidebar has six pages.

- **Explore** lists every record, with ways to filter and search the list.
- **Dashboard** shows the totals: how many records there are, and how many are still proposals or already
  decided.
- **Health** gives each record a score out of 100 and says why it lost points. See
  [what the health score means](#what-the-health-score-means).
- **Adoption** shows how much each team or department uses records.
- **Engagement** shows who reviewed and commented on records, and how long the first review took.
- **Quality** shows whether records follow their template, how long reviews wait, and which records link to or
  affect others. See [the Quality page](#the-quality-page).

Click a record to open it. The record page shows:

- the facts: status, owner, date, and what it is about. "Decided on" says whether the date came from the record
  or from git;
- its **health**, with the reasons;
- what the decision is about, and the repositories behind it;
- the document itself, with diagrams;
- its **activity** in git: commits, pull requests, review comments and open discussions;
- how it **relates** to other records and to components, as a picture and as a list.

Every picture has a list or a table that says the same thing, so the pages work with a screen reader and a
keyboard.

### Who sees which records

The numbers are worked out once for the whole catalog. A list of records, and the page of a single record, show only what Backstage's catalog shows to the person looking: if your catalog permissions hide a record from someone, it does not appear in their lists. The totals per organisation (counts, averages, coverage) are aggregates and can still include records that person cannot open. If that matters for your organisation, give the `decision.metrics.read` permission only to people who may see those totals.

### What the health score means

The health score says how well looked after a record is. It is not a judgement of whether the decision was
right. Every record starts at 100. Each problem takes points off, and the record page names the problems it found.

| Problem                                       | What it means, and how to fix it                                                                                                                            | Points off (default) |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| The record cannot be read                     | Backstage found the file but could not use it. See [when a record cannot be read](#when-a-record-cannot-be-read).                                           | 20                   |
| Sections are missing                          | The record skips headings its template asks for. Add them, even if only a line each.                                                                        | up to 25             |
| A proposal has gone quiet                     | A record that is still open has had no commit, comment or pull request activity for 30 days. Decide it, update it, or mark it rejected or withdrawn.        | 15                   |
| An accepted record is past its review date    | The record says when it should be looked at again (`review-by`) and that day has passed. Check it still holds, then set a new date.                         | 10                   |
| The record has no owner                       | Nobody is named as answerable for it. Add an `owner` (see above).                                                                                           | 10                   |
| It was merged without a review                | The pull request that added the record was merged without anyone approving it.                                                                              | 10                   |
| Superseded, but no successor named            | The record says it was replaced, but not by which record. Add the link to the new one.                                                                      | 10                   |
| A link is broken                              | The record links to a file or record that cannot be found.                                                                                                  | 5 each, up to 15     |
| The number is used twice, or is missing       | Two records in the same place share a number, or a numbered record has none.                                                                                | 5                    |
| An ADR is not about anything                  | It has no `decision-for`, so nobody can find it from a component's page.                                                                                    | 5                    |
| A status or lifecycle Backstage does not know | The record uses a status word that is not in the list for its kind. Use a listed one, or [add yours](configure.md).                                         | 5                    |
| Publishing the record failed                  | An attempt to save or publish it from Backstage did not complete, or the published file no longer matches what Backstage holds. The record page says which. | 5                    |
| A diagram has no text description             | A diagram without words is invisible to a screen reader. Add a short description.                                                                           | 2 each, up to 6      |

You can change every weight, and the number of idle days. See `decisionRecords.metrics` in the
[settings reference](configure.md).

#### When a record cannot be read

Backstage found a file that looks like a record but could not use it. There are three causes, and the record page
says which.

- **Broken front matter.** The facts at the top, between the two `---` lines, are not written in a form Backstage can
  read. The usual mistakes are a missing colon, a wrong indent, or a quote that is never closed. Fix the line it points to.
- **The file is too large.** It is bigger than the size Backstage will read. Split it, or move long material into
  a separate file and link to it.
- **An unknown template.** The record asks for a layout by name (`template: something`) that Backstage does not
  have. Use one it knows, or [add yours](configure.md).

### The Quality page

The Quality page has four parts.

- **Template compliance.** How much of its template each record fills in. "Complete 60%" means that 60% of what the template
  asks for is filled in. A record under the minimum is listed with what to add.
- **Review waits.** How long a record's pull request has waited for a first review, or for a decision, against the
  limits your teams set (by default 48 hours for an ADR's first review and 14 days to decide). The table says how long
  it has waited, and how long it was allowed.
- **Links.** Which records link to others, and which stand alone. A record that nothing links to, and that links to
  nothing, is flagged as an orphan. An accepted RFC that no ADR has carried out is flagged too.
- **Impact.** A rough ranking of how much each record matters. See below.

### What the impact index means

The impact index gives each record a score from 0 to 100, so you can see which records have shaped the most. It is
a signpost, not a verdict: a low score does not mean a bad decision, and a high one does not mean a right one. Read
it together with the record.

The score is made of seven parts. Every part is worked out from what is already in git and the catalog, with nobody
filling anything in. Several parts have a ceiling: past it, more of the thing earns no more points. The page prints
that ceiling as "the most points at 365", meaning the part is at its maximum once it reaches that number.

| Part               | Points | What it asks                                                                                                                                  | Earns the most points when                 |
| ------------------ | ------ | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| **Reach**          | 25     | How many things does it decide for, and how many other records refer to it?                                                                   | the two add up to 5 or more                |
| **Adoption**       | 20     | How many other records link to it?                                                                                                            | 5 or more link to it                       |
| **Implementation** | 15     | Was it carried out? An RFC counts when an ADR implements it. An ADR counts when it names the RFC it implements and a pull request was merged. | it was carried out                         |
| **Durability**     | 15     | How long has it stood, accepted and not replaced?                                                                                             | it has stood for 365 days or more (a year) |
| **Engagement**     | 10     | How many different people reviewed or commented?                                                                                              | 5 or more people took part                 |
| **Timeliness**     | 10     | Was it decided within the time your team allows (14 days for an ADR, 30 for an RFC)?                                                          | it was decided within the limit            |
| **Reviewed**       | 5      | Did someone approve it before it was merged?                                                                                                  | it was approved                            |

For example, a record that has stood for 93 days gets about a quarter of the 15 durability points. Every one of the
numbers (the points and the ceilings) can be changed in `decisionRecords.metrics.impact`; see the
[settings reference](configure.md). The points must add up to 100.

With fewer than ten records of one kind, the page says "not enough data" instead of calling a record high or low,
because a ranking of a few records says little.

### What a record is about

A record can name the services, systems, domains, APIs or resources it concerns, with `decision-for`. The record page
then shows **What this decision is about**: the names you gave, and the repositories where the code for those things
lives, so a reader can go from the decision to the code. It is a map, not a score. Repository health, such as build
results and pull request times, lives in Tech Insights, and a record with no `decision-for` is not marked down for it.

For an accepted record the same panel adds **Before and after**. For each repository it compares the pull requests merged
a week, and the median hours to merge, in the complete weeks before and after the decision date. It takes the same number
of weeks on each side, up to eight, and needs at least three on each side, otherwise it says there is not enough history.
It shows what changed around the decision, not that the decision caused it, and a repository shared by several
components covers all of them. You can reword that caution with `decisionRecords.metrics.pages.beforeAfter`.
The figures come from the repository facts the catalog module collects, so a repository it has not read yet shows "not available".

[Link decisions to services and repositories](link-decisions.md) has an example for each case: one service,
several, a monorepo (one repository that holds many services), a system, a domain, and records kept in a central repository.

### Home page widgets

The plugin adds two widgets you can put on the Backstage home page: **DecisionHealth** (the overall picture) and
**OpenProposals** (what is waiting for a decision). Use the home page's customise option to add them.

## The organisation tree

Open **Organisations** in the sidebar. The tree has three levels: an **org** (a whole company or division),
**sub-orgs** inside it, and **teams** inside those. Records are rolled up along the tree, so you can ask "how are
the decisions in Fintech?" and not only "in Payments?".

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

## See your cryptography

A _cryptography bill of materials_ (CBOM) lists the algorithms, protocols, certificates and keys a service uses. The
`cbom` plugin reads a [CycloneDX](https://cyclonedx.org/capabilities/cbom/) CBOM and adds a **Cryptography** tab to
every component.

1. Add the packages `@gpachnanda/plugin-cbom` to your app and `@gpachnanda/plugin-cbom-backend` to your backend.
2. Make the CBOM in your pipeline, for example with [CBOMkit](https://github.com/PQCA/cbomkit).
3. Put it beside the component's source as `cbom.json`, or say where it is:

```yaml
metadata:
  annotations:
    cbom.backstage.io/location: https://ci.example.com/payments-api/cbom.json
```

The tab shows how many assets have each status, and lists them worst first. Select an asset to see every place it is
used.

| Status             | What it means by default                                   |
| ------------------ | ---------------------------------------------------------- |
| Deprecated         | Broken or withdrawn, such as MD5, SHA-1, ECB and TLS 1.1   |
| Quantum-vulnerable | A public-key algorithm a quantum computer is able to break |
| Not assessed       | No rule matches it                                         |
| Acceptable         | None of the above                                          |

Selecting an asset also shows why it has its status, what to use instead, and which other components use it. **Download
CBOM** saves the file.

### Link assets to decisions

Name the algorithms a record chose in its front matter. The record must also be a `decision-for` the component:

```yaml
---
status: accepted
decision-for: [component:default/payments-api]
crypto: [RSA-2048]
---
```

For a record you cannot change, list it under [`cbom.decisions`](configure.md#cryptography-cbom).

A flagged asset has a **Propose a decision** action. It opens a pull request with a draft ADR, through decision
records. It needs the permission to create records and a repository that
[allows pull requests](configure.md). Nothing is written to a default branch.

### See the whole organisation

The **Cryptography** page in the sidebar shows, for the components you can read:

- **By organisation:** each owner's flagged assets, how many have a decision, and how many components have no CBOM.
  A component with no CBOM has not been checked, so a zero does not mean it is clean.
- **By algorithm:** every algorithm and who uses it.
- **Expiring certificates:** those that have expired or expire soon.

A status is a first sort, not a security review. Your security team can
[change the rules](configure.md#cryptography-cbom).

## See your architecture

The `topologue` plugin shows the pictures that [Topologue](https://gautampachnanda101.github.io/topologue/) exports.
It never draws them itself: you run `topo export` in your pipeline, commit the result, and Backstage reads it. To set
it up, see [Add architecture pictures](architecture.md).

An entity that names a workspace, with the annotation `topologue.dev/workspace`, gets an **Architecture** tab and a card
on its overview. The **Architecture** page in the menu lists every such entity, with the state of its export in words:
current, out of date or cannot tell. Systems and Domains also get a **Catalog diagram** tab, drawn from the catalog.

On the tab:

- Show a picture as a **Picture** or as **Text**. The text lists the elements and the lines between them, for anyone who
  cannot see the picture.
- Pick a box with the pointer, or with the keyboard: Tab to it, then Enter or Space. Zoom with the buttons, or with the
  mouse wheel while you hold Ctrl.
- Each box says whether the catalog has a page for it, in words and not only by colour. A box with a catalog page ends
  its name with "In the catalog" and its words are underlined. Picking it shows a link to that page. A box without one
  says "Diagram only". People and external systems are usually like that, and picking one says that it appears only in
  the diagram.

To give a box a catalog page, put two annotations on the entity that stands for it. The path is the one shown when you
pick the box:

```yaml
metadata:
  annotations:
    topologue.dev/workspace: 9c5c5a70-b502-4e4a-bc72-f7994fc91263
    topologue.dev/path: payments.ledger-db
```

Any kind of entity can stand for a box, a Resource for a datastore for example. Only a Component, System or Domain gets
its own Architecture tab. To feed Tech Insights and search with the same pictures, see
[Architecture with Tech Insights, search and organisation units](topologue-integrations.md). The settings are in the
[settings reference](configure.md#architecture-pictures-topologue).

## Tech Insights (optional)

Tech Insights is a Backstage add-on that shows scorecards: pass or fail checks about your components. If you use it,
add `@gpachnanda/plugin-tech-insights-backend-module-decision-records`. It gives Tech Insights facts about each record,
such as how long it has waited, so you can build scorecards with them.

It also gives each repository facts such as its **bus factor** (the fewest people who wrote half of the commits: a low number
means knowledge sits with very few people) and its **pull request lead time** (how long a pull request takes from
opening to merging), with four default checks. Its own README shows the two lines to add.

## Sorting and searching tables

Every table on the Quality tab has a search box above it and a button in each column heading. Press a heading to sort by that column, and press it again to reverse the order. Type in the search box to keep only the rows that contain your words in any column. A line under the box says how many rows are shown, for example "2 of 9 rows shown", and screen readers announce it. If a table has a "Show more" button, sorting and searching cover only the rows already loaded.
