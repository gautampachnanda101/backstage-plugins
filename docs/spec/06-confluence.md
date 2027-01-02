---
id: SPEC-06
title: Confluence publisher module
package: '@gpachnanda/plugin-decision-records-backend-module-confluence'
depends_on: [SPEC-02, SPEC-04]
adrs: [ADR008, ADR015, ADR016, ADR017]
milestone: M7
req_prefix: CONF
---

# SPEC-06 · Confluence publisher

> **Summary:** This module provides a `DecisionRecordPublisher` that mirrors records into Confluence, Cloud or
> Data Center, as read-only pages. Pages are arranged in an org tree, are idempotent by content hash, and are
> never deleted. Restrictions fail closed for private records, and repo content cannot inject macros.

## At a glance

|          |                                                                                                                                             |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Package  | `@gpachnanda/plugin-decision-records-backend-module-confluence` (`backend-plugin-module`, pluginId `decision-records`)                      |
| Owns     | `ConfluencePublisher`, the storage-format renderer, the page-tree builder, the restriction verifier                                         |
| Used by  | `PublishService` (SPEC-04 BE-PUB-\*)                                                                                                        |
| Must not | Delete pages, publish to spaces outside the allowlist, publish private records without `allowPrivate`, or emit macros outside the allowlist |

## 1. Configuration

### Interface

```yaml
decisionRecords:
  publishers:
    confluence:
      enabled: true                    # global kill switch
      baseUrl: https://acme.atlassian.net/wiki
      deployment: cloud                # cloud | datacenter
      auth:
        cloud:
          cloudId: 11111111-2222-3333-4444-555555555555     # calls go through api.atlassian.com
          oauth: { clientId: ${CONFLUENCE_CLIENT_ID}, clientSecret: ${CONFLUENCE_CLIENT_SECRET} }
          # or, instead of oauth:  email: svc-decisions@acme.io, apiToken: ${CONFLUENCE_TOKEN}
        # datacenter: { pat: ${CONFLUENCE_PAT} }
      allowedSpaces: [PAY, ARCH, PLAT]
      defaultSpace: ARCH
      mode: auto                       # auto = on the schedule below | manual (manual publish is always allowed)
      schedule: { cron: '0 * * * *' }  # when mode is auto: a Backstage schedule (cron or frequency); default every 10 minutes
      labels: [architecture-decision, backstage-managed]   # added to every page, next to the record's tags
      pageTree: '{org}/{subOrg}/{team}/{repo}' # placeholders: {org} {subOrg} {team} {repo} {kind}
      orgs:                            # where an org unit's records go (BE-PUB-8)
        acme: { space: ARCH, parentPageId: '327682' }
      titlePattern: '{unit}-{KIND}-{number} {title}' # also {kind}
      numberWidth: 4                   # digits a number is padded to (CONF-PUB-12)
      onDrift: overwrite-and-audit     # overwrite-and-audit | stop
      lockEdits: false                 # restrict page edits to the service account
      useDrawioMacro: false            # ADR016 optional draw.io macro
      concurrency: 2
      privateRepos:                    # records of private repositories
        publish: false                 # the owner's switch (default: off)
        access: groups                 # groups: restrict each page | space: the space's permissions decide
        groups: [engineering]          # when the unit names none (orgs.<unit>.readGroups)
```

### Rules

- **CONF-CFG-1** MUST validate the config with zod, and refuse to start the module when `allowedSpaces` is empty while `enabled` is true.
- **CONF-CFG-2** MUST mark `apiToken`, `pat` and `clientSecret` with `@visibility secret`.
- **CONF-CFG-3** MUST let the publishing trigger be chosen: `mode: auto` publishes the records that changed on `schedule` (a Backstage schedule: `cron` or `frequency`; default every 10 minutes), and `mode: manual` publishes only when someone asks. An org unit can set its own `mode` and `space` (SPEC-02), so one org can follow the schedule while another is published by hand, and each org's records go to its own space. A person publishing by hand can also choose the space, from `allowedSpaces` only (BE-PUB-5).
- **CONF-CFG-4** MUST refuse to start the module with `deployment: datacenter` and say that Data Center is not supported yet. This module publishes to Confluence Cloud only until the Data Center endpoints are built and tested.
- **CONF-CFG-5** MUST refuse a `baseUrl` that is not https (plain http is allowed for `localhost`, for tests), a `defaultSpace` that is not in `allowedSpaces`, credentials that do not match `deployment`, and a space key that is not a plain key, and its errors MUST NOT contain a credential.
- **CONF-CFG-7** MUST warn at startup when the site is not on this machine and the link back to Backstage (BE-PUB-9) is empty or names `localhost` or `127.0.0.1`.

- **CONF-CFG-8** MUST accept exactly one way to sign in to Cloud: `email` with `apiToken`, or `oauth` with `clientId` and `clientSecret`, which also needs `cloudId`. When `cloudId` is set, the API MUST be called at `https://api.atlassian.com/ex/confluence/{cloudId}/wiki` (OAuth tokens and scoped API tokens work only there); links written for readers MUST still use `baseUrl`.

- **CONF-CFG-9** MUST publish private records only when `privateRepos.publish` is true (default false), and MUST refuse to start when it is true with `access: groups` and neither `privateRepos.groups` nor any `orgs.<unit>.readGroups` names a group.

- **CONF-CFG-10** MUST register one publisher for `decisionRecords.publishers.confluence` and for every other `decisionRecords.publishers.<id>` with `type: confluence` that is enabled, each under its id with its own site, credentials, spaces, mode and schedule, and MUST name that id in its errors and warnings. An instance may list the org units it serves in `units` (BE-PUB-17); an empty list is refused.

### Signing in with OAuth

- **CONF-AUTH-1** MUST get an OAuth access token with the client credentials grant from `https://auth.atlassian.com/oauth/token` (form encoded), keep it in memory only until a minute before it expires, and ask once when several calls need it at the same time. A failed request MUST report the status and no credential.
- **CONF-AUTH-2** MUST, when a call with an OAuth token answers 401, get a new token and send the request once more.

The user-consent flow (3LO) is not supported: a scheduled publisher has no user to consent, and its rotating refresh token would have to be stored.

#### Tests

- [x] **T-CONF-AUTH-1** the client id and secret are exchanged for a Bearer token (CONF-AUTH-1)
- [x] **T-CONF-AUTH-2** the token is reused until it is about to expire, and asked for once by calls made together (CONF-AUTH-1)
- [x] **T-CONF-AUTH-3** a refused or unusable answer fails with no credential and is not kept (CONF-AUTH-1)
- [x] **T-CONF-AUTH-4** a 401 gets a new token and retries once (CONF-AUTH-2)

## 2. Publish algorithm

### Rules

- **CONF-PUB-1** MUST return `refused` when the kill switch is off (reason `disabled`), no space is named and there is no `defaultSpace` (`no-space`), the space is not allowlisted (`space-not-allowed`) or does not exist (`space-not-found`), or the record is `private` and `allowPrivate` is false (`private`). An error from Confluence MUST be a `failed` result with the status in its reason, never an exception and never a credential.
- **CONF-PUB-2** MUST return `skipped-unchanged` when `previous.contentHash === record.contentHash`, without calling Confluence.
- **CONF-PUB-3** MUST resolve the parent chain from `pageTree`, creating missing parent pages. Parent titles are the org path segments and, for a repository that belongs to one service, its name. A `central` repository (SPEC-02) has no level of its own, so `{repo}` is empty and its records sit under the unit that owns them. A created parent's body is the `children` macro listing every page beneath it, and parents are cached by (space, path) for 1 hour; records published at the same time wait for the same parent instead of each creating one. A page title is unique in a space, so when a parent or a record page cannot be created because its title is taken, the title is made unique by adding its place in the tree (parents) or the repo and then the whole path (records), never by failing.
- **CONF-PUB-4** MUST create the page when there is no `previous`. Otherwise it MUST update it with `version.number = current + 1`.
- **CONF-PUB-5** MUST, before an update, compare the live page version with `previous.version`. If they differ (drift):
  - `onDrift: overwrite-and-audit` → continue and audit `DRIFT_DETECTED`
  - `onDrift: stop` → return `refused` with reason `drift`, and add warning `DRIFT_DETECTED`
- **CONF-PUB-6** MUST, for `private` records, unless `target.access` is `space`, apply view restrictions for the configured groups (`target.readGroups`) **on create**, and verify them **on every update**. Confluence restricts by group id, so the groups are looked up by exact name first. A private record with no groups, or a group that is not found, is `refused`. On create the page is made with a placeholder body, restricted, checked, and only then given its content, so the content is never readable by anyone wider. If the restrictions are missing or wider (any other group, or any user but the service account), return `refused` with reason `restriction`, and add `RESTRICTION_CHECK_FAILED` (fail closed).
- **CONF-PUB-15** MUST, when `target.access` is `space`, publish a private record with no page restriction: the owner has said the space's own permissions decide who reads it.
- **CONF-PUB-16** MUST, when Confluence rejects a diagram image, still attach the others, rewrite the page with that diagram as its source, and return `published` with `DIAGRAM_FAILED` and a reason that names the image and status. It is tried again when the record next changes.
- **CONF-PUB-7** MUST apply edit restrictions limited to the service account when `lockEdits` is true.
- **CONF-PUB-8** MUST attach every diagram image available from `DiagramService` (repo images, and renders from registered renderers, BE-DIA-8), de-duplicated by hash: skip it when an attachment of that name already has the same hash in its comment. An attachment is named `diagram-<first 8 hex of the hash>.<png|svg>` (the png when there is one; a JPEG, GIF or WebP from the repository keeps its format), its comment is `sha256:<hash>`, and an inline diagram is matched to its fenced block or `@startuml` block by diagram type (`puml` is PlantUML, `dot` is Graphviz), in order, and an image by its path. A diagram with no image yet MUST be published as a `code` macro holding the source, plus a "View diagram in Backstage" link.
- **CONF-PUB-9** MUST set the page labels from the configured `labels` and the tags, normalised to `[a-z0-9-_]` with at most 50 characters each, without duplicates.
- **CONF-PUB-10** MUST store `contentHash` and `gitSha` as page properties.
- **CONF-PUB-11** MUST make `retire()` update the page with a "This decision is superseded/removed" banner and never delete it. The backend calls it for superseded records only (BE-PUB-21).
- **CONF-PUB-12** MUST title a page from `titlePattern`. `{number}` is padded with zeros to `numberWidth` digits. `{unit}` is the name of the owning unit, upper-cased with `-` for spaces, for a record of a `central` repository, and empty otherwise; an empty `{unit}-` is dropped. So two units' records with the same number can be told apart, and a service's own records stay short.
- **CONF-PUB-13** MUST, on an update, put the page where a new one would go and give it the title a new one would get, so that a change of layout, ownership or parent page moves the pages already published. It never deletes the folder pages left empty (CONF-PUB-11, ADR015). A change of layout publishes every record again (NODE-PUB-1), at the next manual publish.
- **CONF-PUB-14** MUST keep the pages under one parent in title order: a page that is new, moved or renamed is put before the first sibling whose title sorts after its own, one at a time under each parent. It then reads the page's version again, for the drift check.

### Endpoints (Cloud v2 first, v1 where v2 lacks the feature; verify before use, SCM-ALL-9 applies)

| Need            | Cloud                                                                                                                                                                                                                       | Data Center                             |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| space id        | `GET /api/v2/spaces?keys=KEY`                                                                                                                                                                                               | `GET /rest/api/space/KEY`               |
| find child page | `GET /api/v2/pages/{id}/children` (follow `_links.next`, `limit` up to 250)                                                                                                                                                 | `GET /rest/api/content/{id}/child/page` |
| create page     | `POST /api/v2/pages` `{spaceId, parentId, title, body:{representation:'storage', value}}`                                                                                                                                   | `POST /rest/api/content`                |
| update page     | `PUT /api/v2/pages/{id}` with `version.number`                                                                                                                                                                              | `PUT /rest/api/content/{id}`            |
| move page       | `PUT /rest/api/content/{id}/move/before/{targetId}`                                                                                                                                                                         | same                                    |
| properties      | `POST/PUT /api/v2/pages/{id}/properties`                                                                                                                                                                                    | `/rest/api/content/{id}/property`       |
| labels          | `POST /rest/api/content/{id}/label`                                                                                                                                                                                         | same                                    |
| restrictions    | `PUT /rest/api/content/{id}/restriction`, read with `GET .../restriction/byOperation/read`; groups are sent as `{type:'group', id}` and found with `GET /rest/api/group/picker?query=NAME`                                  | same                                    |
| attachments     | `PUT /rest/api/content/{id}/child/attachment` (multipart `file`, `comment`, `minorEdit`) with `X-Atlassian-Token: no-check`; list with `GET /api/v2/pages/{id}/attachments` (it has `comment`; the v1 API cannot list them) | same                                    |

### Tests (msw Confluence mock)

- [x] **T-CONF-PUB-1** each refusal reason, in order, and none of them calls Confluence (CONF-PUB-1)
- [x] **T-CONF-PUB-2** unchanged content makes zero HTTP calls (CONF-PUB-2)
- [x] **T-CONF-PUB-3** the parent tree is created once and reused, found again after the cache expires, put under the org's parent page, and a title that is taken is made unique (CONF-PUB-3)
- [x] **T-CONF-PUB-4** create, then update, with the version incremented (CONF-PUB-4)
- [x] **T-CONF-PUB-5** drift under both `onDrift` modes (CONF-PUB-5)
- [x] **T-CONF-PUB-6** private record: restricted before it has content; then widened, missing or extra restrictions, an unknown group, no group, and restrictions Confluence did not apply → refused (CONF-PUB-6)
- [x] **T-CONF-PUB-15** `access: space` publishes a private record without a restriction (CONF-PUB-15)
- [x] **T-CONF-PUB-16** a rejected image becomes its source on the page, and the record is published (CONF-PUB-16)
- [x] **T-CONF-PUB-7** attachment de-duplication, and a missing image falls back to code plus link (CONF-PUB-8)
- [x] **T-CONF-PUB-8** retire never calls DELETE (CONF-PUB-11)
- [x] **T-CONF-PUB-9** two records of a new repository published at once make one parent tree (CONF-PUB-3)
- [x] **T-CONF-PUB-10** fence aliases and `@startuml` blocks get their image (CONF-PUB-8)
- [x] **T-CONF-PUB-11** a JPEG, GIF or WebP is attached with its own type (CONF-PUB-8)
- [x] **T-CONF-PUB-12** a central repository has no folder of its own and names the unit and padded number in the title; a service's does not (CONF-PUB-3, CONF-PUB-12)
- [x] **T-CONF-PUB-13** a page published before moves and takes its new title when the layout changes (CONF-PUB-13)
- [x] **T-CONF-PUB-14** pages under one parent are in title order, also when published together (CONF-PUB-14)
- [x] **T-CONF-RND-5** a configured type uses its app macro (CONF-RND-7)
- [x] **T-CONF-RND-8** a folder page lists the pages beneath it (CONF-PUB-3)
- [x] **T-CONF-CFG-18** unknown types and unsafe names are refused (CONF-RND-7)
- [x] **T-CONF-CFG-19** the warning for a link only this machine can open (CONF-CFG-7)
- [x] **T-CONF-CFG-17** an org destination needs an allowlisted space and a page id (BE-PUB-8)

### Stub and contracts

The tests run against a stub of Confluence Cloud and of Atlassian's token endpoint, so no account is needed.

- **CONF-STUB-1** MUST test two instances together, one signed in with an API token and one with an OAuth client through the gateway, and show that each writes only to its own site.
- **CONF-STUB-2** MUST have the token endpoint stub refuse a wrong client, and let the tests withdraw a token, so that sign-in and renewal run as they would (CONF-AUTH-1, CONF-AUTH-2).
- **CONF-STUB-3** MUST check, in CI, every request the publisher makes and every answer of the stub in that run against Atlassian's published OpenAPI definitions, downloaded at run time and never committed. The check is not a required one, because it depends on that download.
- **CONF-STUB-4** MUST offer the same stub as a server on this machine (`yarn demo:confluence`, on `127.0.0.1` only; the demo image's container is the one exception, TST-IMG-37), with a plain preview of the published pages that says it is not Confluence's rendering and runs no script from a page. The demo repositories MUST hold at least one detailed RFC and ADR with several kinds of diagram, each with a caption that says the same in words (CNV-A11Y-9).

#### Tests

- [x] **T-CONF-STUB-1** each instance signs in its own way and writes only to its own site (CONF-STUB-1)
- [x] **T-CONF-STUB-2** a withdrawn token is replaced and the call is sent again (CONF-STUB-2, CONF-AUTH-2)
- [x] **T-CONF-STUB-3** the run exercises every operation the client uses (CONF-STUB-3)
- [x] **T-CONF-STUB-5** the preview shows images, code and tables, and marks what only Confluence can draw (CONF-STUB-4)
- [x] **T-CONF-STUB-6** a page and its image sent over HTTP are shown, with scripts switched off (CONF-STUB-4)
- [x] **T-CONF-STUB-7** the stub listens on this machine only unless `CONFLUENCE_LOCAL_HOST` names another address (covers CONF-STUB-4)
- [x] **T-CONF-STUB-4** the check names an unknown operation, parameter, status or field, and a body that does not fit (CONF-STUB-3)

### Rate limits

Confluence Cloud limits how much each app or account may call, and answers an excess with HTTP 429 and a `Retry-After` header.

- **CONF-API-1** MUST, on HTTP 429 (and on 503 with a `Retry-After`), wait for the time in `Retry-After` (seconds or a date; 2, 4, 8 seconds when it is missing; never more than 60 seconds) and send the same request again, at most 3 times. After that it MUST fail with the status and no credential. It MUST NOT send a request faster to catch up, and publishing MUST stay within the `concurrency` setting (BE-PUB-7).
- **CONF-API-2** MUST keep the calls few: an unchanged record makes none (CONF-PUB-2), a new or moved page reads its siblings once to take its place (CONF-PUB-14), a space, a parent page and the account are looked up once and kept, and an attachment that is already there is not uploaded again (CONF-PUB-8).

- **CONF-API-3** MUST follow a `_links.next` address both from the site (`/wiki/…`) and through the gateway (`/ex/confluence/{cloudId}/wiki/…`).

#### Tests

- [x] **T-CONF-API-3** a next link through the gateway is followed (CONF-API-3)
- [x] **T-CONF-API-1** a 429 is retried after its `Retry-After` (a number of seconds, a date, or none), at most 3 times, and then fails; a wait is never over 60 seconds (CONF-API-1)
- [x] **T-CONF-API-2** a second publish of the same record, and a second record in the same repo, make no repeat lookups (CONF-API-2)

## 3. Storage-format rendering

### Rules

- **CONF-RND-1** MUST convert markdown to Confluence storage XHTML with an allowlist renderer built on the mdast. It MUST NOT pass raw HTML through.
- **CONF-RND-2** MUST XML-escape every text node, so `<ac:…>`, `{html}` and wiki markup in repo content come out as literal text.
- **CONF-RND-3** MUST emit only these macros: `status` (lozenge, colour from the status **category**), `info` (the "Source of truth is git" banner with the Backstage link), `toc`, `code` (language from the fence), `drawio` when `useDrawioMacro` is on, and `children` on folder pages (CONF-PUB-3).
- **CONF-RND-4** MUST allow only the link schemes `http`, `https` and `mailto`. Images MUST come from attachments only.
- **CONF-RND-7** MUST, for a diagram type named in `diagramMacros`, write the configured app macro (its name and parameters) with the diagram source as a plain-text body instead of an image or a code block. It is the one exception to CONF-RND-3. It works only with an app whose macro reads its source from its body. Names are limited to letters, digits, `_` and `-`.
- **CONF-RND-5** MUST render tables with `<th>` header cells, give every image an `ac:alt` from the diagram alt (or the generated alt, ADR017), and keep heading levels re-based under the page title.
- **CONF-RND-6** MUST place a metadata table at the top with these rows: status label, owner, deciders, date, repo link, Backstage link.

### Tests

- [x] **T-CONF-RND-1** a macro-injection corpus (`<ac:structured-macro>`, `{html}`, `<script>`) renders as escaped text (CONF-RND-1, CONF-RND-2)
- [x] **T-CONF-RND-2** the only macros present belong to the allowlist (CONF-RND-3)
- [x] **T-CONF-RND-3** `javascript:` links are dropped (CONF-RND-4)
- [x] **T-CONF-RND-4** an accessibility snapshot: `th` present, alt present, heading order (CONF-RND-5)

## 4. Connection test

### Rules

- **CONF-TEST-1** MUST make `testConnection()` verify the token, read access to every allowlisted space, and write permission on each space, checked with `POST /rest/api/content/{id}/permission/check` on the space's home page. It does not create a page, because ADR015 forbids deleting one afterwards. It MUST also report whether the account **has** delete permission, which is a warning that ADR015 forbids.

### Configuration tests

- [x] **T-CONF-CFG-1** no section → no settings (CONF-CFG-1)
- [x] **T-CONF-CFG-2** the defaults: off, manual, the page tree and title pattern, the labels (CONF-CFG-1, CONF-CFG-3)
- [x] **T-CONF-CFG-3** a trailing slash is trimmed, and a Data Center token is read (CONF-CFG-1)
- [x] **T-CONF-CFG-4** a disabled module may have no allowed spaces (CONF-CFG-1)
- [x] **T-CONF-CFG-5** the default space must be an allowed space (CONF-CFG-5)
- [x] **T-CONF-CFG-6** an address that is not https, or not an address, is refused (CONF-CFG-5)
- [x] **T-CONF-CFG-7** plain http is allowed for localhost (CONF-CFG-5)
- [x] **T-CONF-CFG-8** credentials must match the deployment (CONF-CFG-5)
- [x] **T-CONF-CFG-9** a bad space key, mode or concurrency is refused (CONF-CFG-5)
- [x] **T-CONF-CFG-10** an error never contains the token (CONF-CFG-5)
- [x] **T-CONF-CFG-11** a section that is not an object is refused and named (CONF-CFG-5)
- [x] **T-CONF-CFG-12** a schedule and labels are read, so publishing can follow a cron (CONF-CFG-3)
- [x] **T-CONF-CFG-13** the module registers the publisher when enabled, also without an app address (CONF-CFG-1)
- [x] **T-CONF-CFG-14** it registers nothing while the section is absent or the kill switch is off (CONF-CFG-1)
- [x] **T-CONF-CFG-15** a Data Center site stops the start-up with a clear message (CONF-CFG-4)
- [x] **T-CONF-CFG-16** it signs in with Basic auth and never logs the token (CONF-CFG-5)
- [x] **T-CONF-CFG-20** an OAuth client is read, and calls go through the gateway while links keep the site (CONF-CFG-8)
- [x] **T-CONF-CFG-21** a scoped API token uses the gateway when the cloud id is set (CONF-CFG-8)
- [x] **T-CONF-CFG-22** half a credential, two credentials, or OAuth without a cloud id is refused (CONF-CFG-8)
- [x] **T-CONF-CFG-23** the module gets a token, calls the gateway with it and never logs the secret (CONF-CFG-8, CONF-AUTH-1)
- [x] **T-CONF-CFG-24** private repositories are off by default (CONF-CFG-9)
- [x] **T-CONF-CFG-25** turning them on needs named groups, or `access: space` (CONF-CFG-9)
- [x] **T-CONF-CFG-26** one publisher for each enabled instance, under its own id (CONF-CFG-10)
- [x] **T-CONF-CFG-27** a wrong instance setting is named by its id (CONF-CFG-10)

## Additional coverage tests

These tests cover MUST rules that the area test lists above do not.

- [x] **T-CONF-COV-1** enabled with empty allowedSpaces → module init fails with a clear error (covers CONF-CFG-1)
- [x] **T-CONF-COV-2** config schema marks apiToken, pat and clientSecret as secret (covers CONF-CFG-2)
- [x] **T-CONF-COV-3** with `lockEdits` the edit restriction contains only the service account (covers CONF-PUB-7)
- [x] **T-CONF-COV-4** tags `Event Bus!` and a 60-char tag → labels `event-bus` and a 50-char label (covers CONF-PUB-9)
- [x] **T-CONF-COV-5** page properties contain contentHash and gitSha after publish (covers CONF-PUB-10)
- [x] **T-CONF-COV-6** rendered page starts with the metadata table rows in the documented order (covers CONF-RND-6)
- [x] **T-CONF-COV-8** a page has the "source of truth is git" banner and a table of contents, and a retired page also has its notice (covers CONF-RND-3)
- [x] **T-CONF-COV-7** testConnection reports ok for read/write and warns when the account has delete permission (covers CONF-TEST-1)

## Done when

- [ ] Every T-CONF test passes with 100% coverage.
- [ ] The README contains a step-by-step guide to setting up the scoped service account, for both Cloud and Data Center.
