# Backstage plugins: user guide

> **In short:** a set of Backstage plugins that keep your decisions, your organisation, your cryptography and your
> architecture pictures where they already are, in git, and show them in Backstage. This guide shows you how to install
> them, how to set them up, and how to use them. You do not need to read the source code.

## What you get

The plugins fall into four groups. You can use one group without the others.

| Group                                 | What it shows in Backstage                                                                                                  | Where to begin                               |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| **Decision records**                  | Every ADR and RFC in your repositories: a Decisions page, a page for each record, home widgets, search, Tech Insights facts | [Install and try it](install.md)             |
| **Organisation units**                | An organisation tree (teams inside bigger groups), so that numbers roll up by team, and a team's architecture on its page   | [Install and try it](install.md)             |
| **Cryptography (CBOM)**               | A Cryptography tab on each component, and an organisation page, read from CycloneDX cryptography bills of materials         | [Add cryptography](cryptography.md)          |
| **Architecture pictures (Topologue)** | An Architecture page and tab, and a Catalog diagram tab on Systems and Domains, from the pictures that `topo export` writes | [Add architecture pictures](architecture.md) |

Your files stay in git. Backstage only reads them. Nothing is stored in Backstage that cannot be rebuilt from git. The
exception is the organisation tree, which has its own small database.

### Decision records in short

An **ADR** (architecture decision record) says what was decided, and why. For example, "We use PostgreSQL for the
payments service." An **RFC** (request for comments) is a proposal that people discuss before it becomes a decision.
The plugins find those documents in your git repositories and show them in the **Decisions** page, with a list, a
dashboard, a health check and an adoption view, and a page for each record with its text, its history in git and what it
is about.

## The packages

You do not need every package. Each group has a core, and the rest are optional.

### Decision records

| Package                                                               | What it does                                                          | Needed?   |
| --------------------------------------------------------------------- | --------------------------------------------------------------------- | --------- |
| `@gpachnanda/plugin-decision-records`                                 | The pages and widgets you see                                         | Yes       |
| `@gpachnanda/plugin-decision-records-backend`                         | Works out the numbers and serves the records                          | Yes       |
| `@gpachnanda/plugin-catalog-backend-module-decision-records`          | Finds records in git and adds them to the Backstage catalog           | Yes       |
| `@gpachnanda/plugin-search-backend-module-decision-records`           | Lets Backstage search find records, and the words in their diagrams   | Optional  |
| `@gpachnanda/plugin-tech-insights-backend-module-decision-records`    | Gives Tech Insights facts about records, for scorecards               | Optional  |
| `@gpachnanda/plugin-decision-records-backend-module-confluence`       | Publishes records to Confluence as read-only pages                    | Optional  |
| `@gpachnanda/plugin-decision-records-backend-module-diagram-renderer` | Draws the diagrams in records with a Kroki or PlantUML server you run | Optional  |
| `@gpachnanda/plugin-decision-records-common`                          | Shared code. Installed for you                                        | Automatic |
| `@gpachnanda/plugin-decision-records-node`                            | Shared backend code. Installed for you                                | Automatic |

### Organisation units

| Package                                | What it does                                          | Needed?        |
| -------------------------------------- | ----------------------------------------------------- | -------------- |
| `@gpachnanda/plugin-org-units`         | The page where you see and edit the organisation tree | Optional       |
| `@gpachnanda/plugin-org-units-backend` | Stores the tree and serves it to other plugins        | With the above |
| `@gpachnanda/plugin-org-units-common`  | Shared code for the tree. Installed for you           | Automatic      |

### Cryptography (CBOM)

| Package                           | What it does                                              | Needed?        |
| --------------------------------- | --------------------------------------------------------- | -------------- |
| `@gpachnanda/plugin-cbom`         | The Cryptography tab and the organisation page            | Optional       |
| `@gpachnanda/plugin-cbom-backend` | Collects each component's bill of materials and serves it | With the above |
| `@gpachnanda/plugin-cbom-common`  | Shared code. Installed for you                            | Automatic      |

### Architecture pictures (Topologue)

| Package                                | What it does                                                                                           | Needed?        |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------ | -------------- |
| `@gpachnanda/plugin-topologue`         | The Architecture page and tab, and the Catalog diagram tab                                             | Optional       |
| `@gpachnanda/plugin-topologue-backend` | Finds each entity's export, checks it against its source and serves its pictures                       | With the above |
| `@gpachnanda/plugin-topologue-common`  | Shared code. Installed for you                                                                         | Automatic      |
| `@gpachnanda/topologue`                | The `topo` program that draws the Catalog diagram. Optional, and under the Business Source License 1.1 | Optional       |

The Topologue backend package also has two optional parts, which you add on their own line:
`@gpachnanda/plugin-topologue-backend/tech-insights` (facts and checks about each export) and
`@gpachnanda/plugin-topologue-backend/search` (search over workspaces and elements). See
[Architecture with Tech Insights, search and organisation units](topologue-integrations.md).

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

The optional parts each have their own page:

- [Add search](search.md) and [Add Tech Insights](tech-insights.md) for decision records.
- [Add cryptography (CBOM)](cryptography.md).
- [Publish to Confluence](confluence.md).
- [Add architecture pictures (Topologue)](architecture.md), and then
  [Tech Insights, search and organisation units for architecture](topologue-integrations.md).

## What it can and cannot do today

**It can:**

- read ADRs and RFCs from GitHub (an organisation or a personal account), GitHub Enterprise Server, and from
  folders on your computer for trying things out;
- show them in the catalog, with the Decisions pages, the record page (including the repositories behind a decision, and how pull request flow changed before and after it), home widgets, and Tech Insights checks and facts;
- find them in Backstage search, including words inside their diagrams;
- let you build an organisation tree, roll the numbers up by team, and give each team its permissions;
- publish records to Confluence Cloud as read-only pages, from a record page, from the Publish page (one record, many,
  or whole org units) or on a schedule;
- show the cryptography of each component and of the whole organisation from CycloneDX bills of materials, with a
  dialog that proposes a decision as a pull request;
- show the architecture pictures that `topo export` wrote, per entity, say in words whether each box has a catalog
  page, feed Tech Insights and search with them, and show a team's architecture on its organisation unit.

**It cannot yet:**

- read from GitLab, Bitbucket or Azure DevOps. GitHub works. Another host needs a provider registered through the
  extension point;
- offer a screen for proposing a decision outside the cryptography tab. The `POST /records/pr` API exists, and until
  there is a screen you write the record and open the pull request yourself;
- publish to Confluence Data Center;
- turn Backstage `Group` entities into organisation units.

Where a number comes from sample data, the page says "Demo data".

## Know before you deploy

Backstage shows a record to whoever your permission policy allows, and does **not** check who can read its
repository. Records of private repositories are therefore visible to signed-in users unless your policy limits them.

## Getting help

If something goes wrong, start with [troubleshooting](troubleshooting.md). To report a problem or ask for a
feature, open an issue at
[github.com/gautampachnanda101/backstage-plugins/issues](https://github.com/gautampachnanda101/backstage-plugins/issues).
