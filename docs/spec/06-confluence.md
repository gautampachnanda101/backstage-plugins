---
id: SPEC-06
title: Confluence publisher module
package: '@backstage-community/plugin-decision-records-backend-module-confluence'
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
| Package  | `@backstage-community/plugin-decision-records-backend-module-confluence` (`backend-plugin-module`, pluginId `decision-records`)             |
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
        cloud: { email: svc-decisions@acme.io, apiToken: ${CONFLUENCE_TOKEN} }   # scoped service-account token
        # datacenter: { pat: ${CONFLUENCE_PAT} }
        # oauth: { clientId, clientSecret }     # 3LO app alternative
      allowedSpaces: [PAY, ARCH, PLAT]
      defaultSpace: ARCH
      mode: auto                       # auto | manual (manual publish is always allowed)
      pageTree: '{org}/{subOrg}/{repo}' # placeholders: {org} {subOrg} {team} {repo} {kind}
      titlePattern: '{KIND}-{number} {title}'
      onDrift: overwrite-and-audit     # overwrite-and-audit | stop
      lockEdits: false                 # restrict page edits to the service account
      useDrawioMacro: false            # ADR016 optional draw.io macro
      concurrency: 2
```

### Rules

- **CONF-CFG-1** MUST validate the config with zod, and refuse to start the module when `allowedSpaces` is empty while `enabled` is true.
- **CONF-CFG-2** MUST mark `apiToken`, `pat` and `clientSecret` with `@visibility secret`.

## 2. Publish algorithm

### Rules

- **CONF-PUB-1** MUST return `refused` when the kill switch is off, the space is not allowlisted, or the record is `private` and `allowPrivate` is false.
- **CONF-PUB-2** MUST return `skipped-unchanged` when `previous.contentHash === record.contentHash`, without calling Confluence.
- **CONF-PUB-3** MUST resolve the parent chain from `pageTree`, creating missing parent pages. Parent titles are the org path segments, and parents are cached by (space, path) for 1 hour.
- **CONF-PUB-4** MUST create the page when there is no `previous`. Otherwise it MUST update it with `version.number = current + 1`.
- **CONF-PUB-5** MUST, before an update, compare the live page version with `previous.version`. If they differ (drift):
  - `onDrift: overwrite-and-audit` → continue and audit `DRIFT_DETECTED`
  - `onDrift: stop` → return `refused` with reason `drift`, and add warning `DRIFT_DETECTED`
- **CONF-PUB-6** MUST, for `private` records, apply view restrictions mirroring the repo's read principals (the groups are mapped by name) **on create**, and verify them **on every update**. If they are missing or wider, return `refused` with reason `restriction`, and add `RESTRICTION_CHECK_FAILED` (fail closed).
- **CONF-PUB-7** MUST apply edit restrictions limited to the service account when `lockEdits` is true.
- **CONF-PUB-8** MUST attach every diagram image available from `DiagramService` (repo images, Node renders, browser-uploaded SVGs, tier-2 renders), de-duplicated by hash: skip it when the attachment comment holds the same hash. A diagram with no image yet MUST be published as a `code` macro holding the source, plus a "View diagram in Backstage" link.
- **CONF-PUB-9** MUST set the page labels from the tags, normalised to `[a-z0-9-_]` with at most 50 characters each.
- **CONF-PUB-10** MUST store `contentHash` and `gitSha` as page properties.
- **CONF-PUB-11** MUST make `retire()` update the page with a "This decision is superseded/removed" banner and never delete it.

### Endpoints (Cloud v2 first, v1 where v2 lacks the feature; verify before use, SCM-ALL-9 applies)

| Need            | Cloud                                                                                     | Data Center                             |
| --------------- | ----------------------------------------------------------------------------------------- | --------------------------------------- |
| space id        | `GET /api/v2/spaces?keys=KEY`                                                             | `GET /rest/api/space/KEY`               |
| find child page | `GET /api/v2/pages/{id}/children`                                                         | `GET /rest/api/content/{id}/child/page` |
| create page     | `POST /api/v2/pages` `{spaceId, parentId, title, body:{representation:'storage', value}}` | `POST /rest/api/content`                |
| update page     | `PUT /api/v2/pages/{id}` with `version.number`                                            | `PUT /rest/api/content/{id}`            |
| properties      | `POST/PUT /api/v2/pages/{id}/properties`                                                  | `/rest/api/content/{id}/property`       |
| labels          | `POST /rest/api/content/{id}/label`                                                       | same                                    |
| restrictions    | `PUT /rest/api/content/{id}/restriction`                                                  | same                                    |
| attachments     | `PUT /rest/api/content/{id}/child/attachment` with `X-Atlassian-Token: no-check`          | same                                    |

### Tests (msw Confluence mock)

- [ ] **T-CONF-PUB-1** each refusal reason (CONF-PUB-1)
- [ ] **T-CONF-PUB-2** unchanged content makes zero HTTP calls (CONF-PUB-2)
- [ ] **T-CONF-PUB-3** the parent tree is created once and reused (CONF-PUB-3)
- [ ] **T-CONF-PUB-4** create, then update, with the version incremented (CONF-PUB-4)
- [ ] **T-CONF-PUB-5** drift under both `onDrift` modes (CONF-PUB-5)
- [ ] **T-CONF-PUB-6** private record: restrictions applied, then restrictions widened → refused (CONF-PUB-6)
- [ ] **T-CONF-PUB-7** attachment de-duplication, and a missing image falls back to code plus link (CONF-PUB-8)
- [ ] **T-CONF-PUB-8** retire never calls DELETE (CONF-PUB-11)

## 3. Storage-format rendering

### Rules

- **CONF-RND-1** MUST convert markdown to Confluence storage XHTML with an allowlist renderer built on the mdast. It MUST NOT pass raw HTML through.
- **CONF-RND-2** MUST XML-escape every text node, so `<ac:…>`, `{html}` and wiki markup in repo content come out as literal text.
- **CONF-RND-3** MUST emit only these macros: `status` (lozenge, colour from the status **category**), `info` (the "Source of truth is git" banner with the Backstage link), `toc`, `code` (language from the fence), and `drawio` when `useDrawioMacro` is on.
- **CONF-RND-4** MUST allow only the link schemes `http`, `https` and `mailto`. Images MUST come from attachments only.
- **CONF-RND-5** MUST render tables with `<th>` header cells, give every image an `ac:alt` from the diagram alt (or the generated alt, ADR017), and keep heading levels re-based under the page title.
- **CONF-RND-6** MUST place a metadata table at the top with these rows: status label, owner, deciders, date, repo link, Backstage link.

### Tests

- [ ] **T-CONF-RND-1** a macro-injection corpus (`<ac:structured-macro>`, `{html}`, `<script>`) renders as escaped text (CONF-RND-1, CONF-RND-2)
- [ ] **T-CONF-RND-2** the only macros present belong to the allowlist (CONF-RND-3)
- [ ] **T-CONF-RND-3** `javascript:` links are dropped (CONF-RND-4)
- [ ] **T-CONF-RND-4** an accessibility snapshot: `th` present, alt present, heading order (CONF-RND-5)

## 4. Connection test

### Rules

- **CONF-TEST-1** MUST make `testConnection()` verify the token, read access to every allowlisted space, and write permission (a dry-run create in each space). It MUST also report whether the account **has** delete or space-admin permission, which is a warning that ADR015 forbids.

## Additional coverage tests

These tests cover MUST rules that the area test lists above do not.

- [ ] **T-CONF-COV-1** enabled with empty allowedSpaces → module init fails with a clear error (covers CONF-CFG-1)
- [ ] **T-CONF-COV-2** config schema marks apiToken, pat and clientSecret as secret (covers CONF-CFG-2)
- [ ] **T-CONF-COV-3** with `lockEdits` the edit restriction contains only the service account (covers CONF-PUB-7)
- [ ] **T-CONF-COV-4** tags `Event Bus!` and a 60-char tag → labels `event-bus` and a 50-char label (covers CONF-PUB-9)
- [ ] **T-CONF-COV-5** page properties contain contentHash and gitSha after publish (covers CONF-PUB-10)
- [ ] **T-CONF-COV-6** rendered page starts with the metadata table rows in the documented order (covers CONF-RND-6)
- [ ] **T-CONF-COV-7** testConnection reports ok for read/write and warns when the account has delete permission (covers CONF-TEST-1)

## Done when

- [ ] Every T-CONF test passes with 100% coverage.
- [ ] The README contains a step-by-step guide to setting up the scoped service account, for both Cloud and Data Center.
