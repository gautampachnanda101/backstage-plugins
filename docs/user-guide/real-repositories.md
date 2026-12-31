# Try it on real repositories

> **In short:** nine public repositories already hold hundreds of real ADRs and RFCs. Point the plugin at them to
> see it work on real writing, without writing a single record yourself. You need a GitHub token that can read
> public repositories. About ten minutes.

## The repositories

| Repository                                                                                      | Kind | Where the records are         | About how many | Why it is useful                                                  |
| ----------------------------------------------------------------------------------------------- | ---- | ----------------------------- | -------------- | ----------------------------------------------------------------- |
| [backstage/backstage](https://github.com/backstage/backstage)                                   | ADR  | `docs/architecture-decisions` | 17             | A small, tidy set that follows a template                         |
| [adr/madr](https://github.com/adr/madr)                                                         | ADR  | `docs/decisions`              | about 20       | The people who wrote the MADR template, using it                  |
| [npryce/adr-tools](https://github.com/npryce/adr-tools)                                         | ADR  | `doc/adr`                     | a handful      | The original, plain "Nygard" layout, to show a different template |
| [reactjs/rfcs](https://github.com/reactjs/rfcs)                                                 | RFC  | `text`                        | 19             | Proposals with pull request discussion                            |
| [gautampachnanda101/backstage-plugins](https://github.com/gautampachnanda101/backstage-plugins) | ADR  | `docs/architecture-decisions` | more than 30   | This project's own decisions, with its real commit history        |
| [rust-lang/rfcs](https://github.com/rust-lang/rfcs)                                             | RFC  | `text`                        | 650 or more    | A large repository, to see paging, sorting and search at scale    |
| [nodejs/node-eps](https://github.com/nodejs/node-eps)                                           | RFC  | repository root (`0NN-*.md`)  | about 7        | Node.js enhancement proposals, with a status table in each file   |
| [Kotlin/KEEP](https://github.com/Kotlin/KEEP)                                                   | RFC  | `proposals`                   | about 100      | Language proposals from another ecosystem                         |
| [golang/proposal](https://github.com/golang/proposal)                                           | RFC  | `design`                      | about 115      | Go design documents, named by issue number                        |

Counts change as the projects add records.

## Set it up

1. Make a read-only token. On GitHub, open **Settings → Developer settings → Personal access tokens →
   Fine-grained tokens**, choose **Public repositories (read-only)**, and create it. Nothing else is needed.
2. Put it in an environment variable, not in a file you commit:

   ```sh
   export GITHUB_TOKEN=github_pat_xxxxxxxx
   ```

3. Tell Backstage to use it, in `app-config.local.yaml`:

   ```yaml
   integrations:
     github:
       - host: github.com
         token: ${GITHUB_TOKEN}
   ```

4. Turn off the local demo copies, so that Backstage reads from GitHub. In `app-config.local.yaml`:

   ```yaml
   decisionRecords:
     dev:
       localRepos:
         enabled: false
   ```

5. List the repositories. Each one needs a short setting that says where its records are, because they do not use
   the default folders. `org` and `owner` here are only labels for the demo:

   ```yaml
   decisionRecords:
     discovery:
       repos:
         - url: https://github.com/backstage/backstage
           ref: master
           config:
             org: group:default/oss
             owner: group:default/oss
             records:
               - { id: backstage, kind: ADR, path: docs/architecture-decisions }
         - url: https://github.com/adr/madr
           ref: develop
           config:
             org: group:default/oss
             owner: group:default/oss
             records:
               - { id: madr, kind: ADR, path: docs/decisions }
         - url: https://github.com/rust-lang/rfcs
           ref: main
           config:
             org: group:default/oss
             owner: group:default/oss
             records:
               - { id: rust, kind: RFC, path: 'text/*.md' }
   ```

   A folder path reads every Markdown file below it. The Rust repository keeps translations and parts of an RFC in a
   folder of their own, so its path is the glob `text/*.md`, which reads only the RFC files themselves.

   The repository's own `app-config.yaml` already lists all five. If you run the project from this repository,
   step 5 is done for you. You still need the token (steps 1 to 3) and step 4.

6. Start Backstage and wait a minute or two. The first read is the slowest, because it asks GitHub for each record's
   history. Later reads only fetch what changed.

## What to look at

- **Decisions → Explore.** Filter by kind to compare ADRs with RFCs. Search for a word such as "async".
- **Decisions → Quality.** Press **Score** under "Impact" to put the highest-impact records first. Type a word in
  the search box above a table to narrow it. Records from different projects follow different templates, so
  "Template compliance" shows how many of them fit each one.
- **Decisions → Health.** The Rust repository shows how a large set looks. Press **Show more** to load further
  rows; the table tells you that sorting and searching only cover the rows loaded so far.
- **A record's page.** Open any record to read its text and its history in git.

## Limits to know about

- Each repository is read with your token's rate limit. The **Health** tab shows how much of it is left. If you
  hit the limit, reading pauses and resumes by itself.
- These are other people's projects. The plugin reads them; it never writes to them.
- Their records were not written for this plugin, so some will show findings, such as a missing status. That is
  the plugin working as intended, not a fault in the repository.
