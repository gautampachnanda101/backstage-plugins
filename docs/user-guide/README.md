# Decision Records for Backstage: user guide

> **In short:** these plugins let your teams keep decisions where they already are, in git, and see them all
> in Backstage. This guide shows you how to install them, how to set them up, and how to use them. You do not
> need to read the source code.

## What you get

Many teams write down their big technical choices as short documents. There are two common kinds:

- An **ADR** (architecture decision record) says what was decided, and why. For example, "We use PostgreSQL for
  the payments service."
- An **RFC** (request for comments) is a proposal that people discuss before it becomes a decision.

These plugins find those documents in your git repositories and show them in Backstage:

- a **Decisions** page with a list of every record, a dashboard, a health check and an adoption view;
- a page for **each record**, with its text, its history in git, and what it is about;
- two **widgets** for your home page;
- an optional **organisation tree** (teams inside bigger groups), so that numbers roll up by team.

Your records stay in git. Backstage only reads them. Nothing is stored in Backstage that cannot be rebuilt
from git.

## The packages

You do not need every package. The first three are the core.

| Package                                                            | What it does                                                | Needed?        |
| ------------------------------------------------------------------ | ----------------------------------------------------------- | -------------- |
| `@gpachnanda/plugin-decision-records`                              | The pages and widgets you see                               | Yes            |
| `@gpachnanda/plugin-decision-records-backend`                      | Works out the numbers and serves the records                | Yes            |
| `@gpachnanda/plugin-catalog-backend-module-decision-records`       | Finds records in git and adds them to the Backstage catalog | Yes            |
| `@gpachnanda/plugin-org-units`                                     | The page where you see and edit the organisation tree       | Optional       |
| `@gpachnanda/plugin-org-units-backend`                             | Stores the tree and serves it to other plugins              | With the above |
| `@gpachnanda/plugin-tech-insights-backend-module-decision-records` | Gives Tech Insights facts about records, for scorecards     | Optional       |
| `@gpachnanda/plugin-decision-records-common`                       | Shared code. Installed for you                              | Automatic      |
| `@gpachnanda/plugin-decision-records-node`                         | Shared backend code. Installed for you                      | Automatic      |
| `@gpachnanda/plugin-org-units-common`                              | Shared code for the tree. Installed for you                 | Automatic      |

## Where to start

1. [Install and try it](install.md). About ten minutes. You end up with Backstage showing sample records
   from a folder on your computer.
2. [Connect your real repositories](connect-github.md). Reading from GitHub, for an organisation or for your
   own account.
3. [Use it](use.md). Writing records, reading the pages, and what the numbers mean.
4. [Link decisions to services and repositories](link-decisions.md). Examples for one service, many, a monorepo, a system or a domain.
5. [Try it on real repositories](real-repositories.md). Backstage's own ADRs, the MADR project, React and Rust RFCs.
6. [Settings reference](configure.md). Every setting, what it does, and its default.
7. [Run it in Docker](docker.md). A ready-to-run Backstage with these plugins, a database and a Vault, in one command.
8. [Upgrade](upgrade.md) and [troubleshooting](troubleshooting.md), when you need them.

## What it can and cannot do today

**It can:**

- read ADRs and RFCs from GitHub (an organisation or a personal account), GitHub Enterprise Server, and from
  folders on your computer for trying things out;
- show them in the catalog, with the Decisions pages, the record page (including the repositories behind a decision, and how pull request flow changed before and after it), home widgets and Tech Insights checks and facts;
- find them in Backstage search, including words inside their diagrams;
- let you build an organisation tree, and roll the numbers up by team.

**It cannot yet:**

- read from GitLab, Bitbucket or Azure DevOps. They are planned. Until then, only GitHub and local folders work;
- offer the "Propose a decision" screen, which opens a pull request for you. You write the record and open
  the pull request yourself;
- publish records to Confluence;
- turn Backstage `Group` entities into organisation units.

Where a number comes from sample data, the page says "Demo data".

## Getting help

If something goes wrong, start with [troubleshooting](troubleshooting.md). To report a problem or ask for a
feature, open an issue at
[github.com/gautampachnanda101/backstage-plugins/issues](https://github.com/gautampachnanda101/backstage-plugins/issues).

Optional parts: [cryptography (CBOM)](cryptography.md), [publishing to Confluence](confluence.md),
[architecture pictures (Topologue)](architecture.md) and, for those, [Tech Insights, search and organisation
units](topologue-integrations.md).
