---
id: SPEC-05
title: SCM providers (GitHub, GitLab, Bitbucket, Azure DevOps, local)
package: '@backstage-community/plugin-catalog-backend-module-decision-records'
depends_on: [SPEC-02]
adrs: [ADR005, ADR009, ADR014]
milestone: M3
req_prefix: SCM
---

# SPEC-05 · SCM providers

> **Summary:** There are five implementations of `ScmProvider` (SPEC-02 §2): GitHub, GitLab, Bitbucket
> (Cloud and Data Center), Azure DevOps, and a `local` provider for development and tests. Each one handles
> discovery, freshness, activity, PR creation and webhook verification for its SCM, using short-lived,
> least-privilege credentials.

## At a glance

|          |                                                                                        |
| -------- | -------------------------------------------------------------------------------------- | ------ | --------- | ----- | ---------------------------------- |
| Location | `src/scm/<github                                                                       | gitlab | bitbucket | azure | local>/` inside the catalog module |
| Owns     | Vendor API calls, webhook signature checks, credential handling                        |
| Used by  | Discovery and scanning (SPEC-03); authoring, access and webhooks (SPEC-04)             |
| Must not | Log or return credentials, push to a default branch, or store comment bodies or emails |

## 1. Rules for every provider

### Rules

- **SCM-ALL-1** MUST pass the shared contract suite `scmProviderContract` from `plugin-decision-records-node/testUtils`.
- **SCM-ALL-2** MUST use the **reader** identity for every read and the **author** identity only in `openPullRequest`. It MUST throw `NotAllowedError` when no author identity is configured for the host.
- **SCM-ALL-3** MUST wrap every vendor call in a per-host `p-limit(LIMITS.perHostConcurrency)` (from the Backstage tree).
- **SCM-ALL-4** MUST honour rate limits: back off and retry at most 3 times. GitHub uses `@octokit/plugin-throttling` and `@octokit/plugin-retry`. The other providers read `Retry-After` and `RateLimit-*`/`X-RateLimit-*` themselves.
- **SCM-ALL-5** MUST open a circuit for a host after 5 consecutive 5xx or network errors. Calls to that host fail fast for 60 s.
- **SCM-ALL-6** MUST pass errors through `redactError` with all of the host's secrets.
- **SCM-ALL-7** MUST compare webhook signatures with `crypto.timingSafeEqual`, over buffers of equal length.
- **SCM-ALL-8** MUST support self-hosted base URLs from `@backstage/integration` config (GHES, GitLab self-managed, Bitbucket DC, Azure DevOps Server), including custom CA and proxy through the standard Node agent settings.
- **SCM-ALL-9** SHOULD verify each endpoint below against the vendor's current REST docs before implementing. If a documented endpoint differs, use the documented one and note it in `QUESTIONS.md`.
- **SCM-ALL-10** MUST record a PR in `pr_records` only when at least one of its changed paths is a record path.
- **SCM-ALL-11** MUST obtain credentials and request headers only through `@backstage/integration`: `ScmIntegrations`, `DefaultGithubCredentialsProvider`, `DefaultAzureDevOpsCredentialsProvider`, `getGitLabRequestOptions`, `getBitbucketCloudRequestOptions` and `getBitbucketServerRequestOptions`. Verify these names in the installed typings.
- **SCM-ALL-12** MUST use `fetch` for GitLab, Bitbucket and Azure DevOps. `@octokit/rest` (from the Backstage tree) is the only vendor client, and only for GitHub. No other vendor SDK is allowed (ADR019).

### Tests

- [ ] **T-SCM-ALL-1** every provider runs the contract suite against msw handlers (SCM-ALL-1 … SCM-ALL-3)
- [ ] **T-SCM-ALL-2** a 429 with `Retry-After`, then success (SCM-ALL-4)
- [ ] **T-SCM-ALL-3** the circuit opens after 5 errors and closes after 60 s, using fake timers (SCM-ALL-5)
- [ ] **T-SCM-ALL-4** an error response that echoes the token is redacted (SCM-ALL-6)
- [ ] **T-SCM-ALL-5** credentials and headers come from mocked `@backstage/integration` helpers, never from raw config reads (SCM-ALL-11)
- [ ] **T-SCM-ALL-6** an import-graph test: provider modules import no vendor SDK other than `@octokit/*` in the GitHub provider (SCM-ALL-12)

## 2. GitHub / GitHub Enterprise Server

### Rules

- **SCM-GH-1** MUST authenticate reads through `DefaultGithubCredentialsProvider`, i.e. the GitHub App configured under `integrations.github[].apps[]` (ADR021). It MUST NOT add its own GitHub credential block for reading, and MUST read the webhook secret from the integration's `webhookSecret`.
- **SCM-GH-2** MAY accept a classic `token` in `integrations.github` for the reader. BE-CFG-2 then warns about it.
- **SCM-GH-2a** MUST open pull requests with the requesting user's own GitHub token (on-behalf-of), or with a dedicated App from `decisionRecords.authoring.github.app` using `@octokit/auth-app`, and NEVER with the integration App (ADR021 §4).
- **SCM-GH-3** MUST use these endpoints (or GraphQL equivalents with the same data):

  | Need             | Endpoint                                                                                                           |
  | ---------------- | ------------------------------------------------------------------------------------------------------------------ |
  | discovery        | `GET /orgs/{org}/repos?type=all&per_page=100`, or `GET /installation/repositories`                                 |
  | head SHA         | `GET /repos/{o}/{r}/commits/{default_branch}` (`Accept: application/vnd.github.sha`)                               |
  | metadata         | `GET /repos/{o}/{r}` (topics, archived, visibility)                                                                |
  | read principals  | `GET /repos/{o}/{r}/teams`, `GET /repos/{o}/{r}/collaborators?affiliation=direct`                                  |
  | commits per path | `GET /repos/{o}/{r}/commits?path=&since=`                                                                          |
  | PRs for commit   | `GET /repos/{o}/{r}/commits/{sha}/pulls`                                                                           |
  | PR detail        | `GET /repos/{o}/{r}/pulls/{n}` (comments, review_comments), `/pulls/{n}/reviews`, `/pulls/{n}/files`               |
  | review threads   | GraphQL `pullRequest.reviewThreads { totalCount, nodes { isResolved } }`                                           |
  | branches         | `GET /repos/{o}/{r}/branches`, then `GET /compare/{default}...{branch}` for files touched                          |
  | open PR          | `POST /git/refs`, `PUT /contents/{path}` (on the new branch), `POST /pulls`, `POST /pulls/{n}/requested_reviewers` |

- **SCM-GH-4** MUST verify webhooks with `X-Hub-Signature-256 = 'sha256=' + hex(HMAC_SHA256(secret, rawBody))`. The delivery id is `X-GitHub-Delivery`.
- **SCM-GH-5** MUST map `X-GitHub-Event` to `RepoEvent.type` as follows. Other events → undefined.

  | `X-GitHub-Event`                                       | `RepoEvent.type`                                             |
  | ------------------------------------------------------ | ------------------------------------------------------------ |
  | `push`                                                 | `push` (changed paths from commits[].added/modified/removed) |
  | `pull_request`                                         | `pull_request`                                               |
  | `pull_request_review`                                  | `review`                                                     |
  | `pull_request_review_comment`, `issue_comment` on a PR | `comment`                                                    |

### Tests

- [ ] **T-SCM-GH-1** an activity fixture with 3 commits, 2 PRs (one merged, one open with 2 threads) and 1 stale branch maps to the expected `RepoActivity` (SCM-GH-3)
- [ ] **T-SCM-GH-2** the openPullRequest call sequence, and that the default branch is never written (SCM-GH-3, NODE-SCM-3)
- [ ] **T-SCM-GH-3** signature valid, invalid, missing, and second secret (SCM-GH-4)
- [ ] **T-SCM-GH-4** event mapping table (SCM-GH-5)
- [ ] **T-SCM-GH-5** JWT signer injection; the key is never read from config in KMS mode (SCM-GH-1)

## 3. GitLab (SaaS and self-managed)

### Rules

- **SCM-GL-1** MUST authenticate with a group or project access token (reader: `read_api`, `read_repository`; author: `api`, `write_repository`), or with an OAuth or OIDC-exchanged token.
- **SCM-GL-2** MUST use these endpoints:

  | Need             | Endpoint                                                                                                                  |
  | ---------------- | ------------------------------------------------------------------------------------------------------------------------- |
  | discovery        | `GET /groups/{id}/projects?include_subgroups=true&archived=false&per_page=100`                                            |
  | head SHA         | `GET /projects/{id}/repository/branches/{default}`                                                                        |
  | metadata         | `GET /projects/{id}` (topics, archived, visibility, namespace.full_path)                                                  |
  | read principals  | `GET /projects/{id}/members/all`, `GET /projects/{id}/share_with_groups` (from project)                                   |
  | commits per path | `GET /projects/{id}/repository/commits?path=&since=`                                                                      |
  | MRs for commit   | `GET /projects/{id}/repository/commits/{sha}/merge_requests`                                                              |
  | MR detail        | `GET /projects/{id}/merge_requests/{iid}` (user_notes_count), `/approvals`, `/discussions` (resolved counts only)         |
  | open MR          | `POST /projects/{id}/repository/commits` (with `branch`, `start_branch`, `actions`), `POST /projects/{id}/merge_requests` |

- **SCM-GL-3** MUST verify webhooks by comparing `X-Gitlab-Token` with a secret in constant time. When the GitLab instance sends signed webhooks (`webhook-signature` header), it SHOULD verify that signature instead. The delivery id is `X-Gitlab-Event-UUID` (or `Idempotency-Key`).
- **SCM-GL-4** MUST map `Push Hook` → push, `Merge Request Hook` → pull_request, and `Note Hook` on a merge request → comment.

### Tests

- [ ] **T-SCM-GL-1** a subgroup discovery fixture with pagination (SCM-GL-2)
- [ ] **T-SCM-GL-2** an MR activity fixture with discussions, where only counts are kept (SCM-GL-2, NODE-ACT-3)
- [ ] **T-SCM-GL-3** token valid, invalid and rotated (SCM-GL-3)

## 4. Bitbucket Cloud and Data Center

### Rules

- **SCM-BB-1** MUST authenticate on Cloud with a workspace or repository access token, or an OAuth consumer, and on Data Center with HTTP access tokens (repo-read for the reader, repo-write for the author). Headers come from `@backstage/integration` request options (SCM-ALL-11).
- **SCM-BB-2** MUST use these endpoints on Cloud:

  | Need             | Endpoint                                                                                         |
  | ---------------- | ------------------------------------------------------------------------------------------------ |
  | discovery        | `GET /2.0/repositories/{workspace}?q=project.key="X"`                                            |
  | head SHA         | `GET /2.0/repositories/{ws}/{repo}/refs/branches/{default}`                                      |
  | commits per path | `GET /2.0/repositories/{ws}/{repo}/commits?path=` (stop at cursor date)                          |
  | PRs for commit   | `GET /2.0/repositories/{ws}/{repo}/commit/{sha}/pullrequests`                                    |
  | PR detail        | `GET /2.0/repositories/{ws}/{repo}/pullrequests/{id}` (comment_count, participants[].approved)   |
  | open PR          | `POST /2.0/repositories/{ws}/{repo}/src` (multipart, `branch`, `message`), `POST …/pullrequests` |

  On Data Center it MUST use the `/rest/api/1.0/projects/{p}/repos/{r}/…` equivalents.

- **SCM-BB-3** MUST verify webhooks with `X-Hub-Signature: sha256=<hex HMAC>` on both Cloud and Data Center. The delivery id is `X-Request-UUID` (Cloud) or `X-Request-Id` (Data Center).
- **SCM-BB-4** MUST map `repo:push` → push, `pullrequest:*` → pull*request, and `pullrequest:comment*\*` → comment.

### Tests

- [ ] **T-SCM-BB-1** the Cloud and Data Center fixtures produce the same `RepoActivity` shape (SCM-BB-2)
- [ ] **T-SCM-BB-2** signature checks (SCM-BB-3)

## 5. Azure DevOps (Services and Server)

### Rules

- **SCM-AZ-1** MUST authenticate through `DefaultAzureDevOpsCredentialsProvider` from `@backstage/integration`, which supports managed identity and client credentials. Prefer managed identity or workload identity with no stored secret. It MUST NOT depend on `@azure/identity` directly, and MUST NOT use PATs in production (ADR014).
- **SCM-AZ-2** MUST use these endpoints (`api-version=7.1`, or the newest GA version):

  | Need             | Endpoint                                                                                                                                                                              |
  | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | discovery        | `GET {org}/{project}/_apis/git/repositories`                                                                                                                                          |
  | head SHA         | `GET …/repositories/{repo}/refs?filter=heads/{default}`                                                                                                                               |
  | commits per path | `GET …/repositories/{repo}/commits?searchCriteria.itemPath=&searchCriteria.fromDate=`                                                                                                 |
  | PRs              | `GET …/repositories/{repo}/pullrequests?searchCriteria.status=all`, then `/pullRequests/{id}/iterations/{last}/changes` to read the paths. Cache by PR id and `lastMergeSourceCommit` |
  | threads          | `GET …/pullRequests/{id}/threads` (thread count, `status` resolved/active; no content)                                                                                                |
  | open PR          | `POST …/repositories/{repo}/pushes` (new branch + change), `POST …/pullrequests`                                                                                                      |

- **SCM-AZ-3** MUST verify service hooks with basic authentication (the username from config, the password = a secret), plus an optional custom header secret. The delivery id is the payload `id` (validated with zod).
- **SCM-AZ-4** MUST map `git.push` → push, `git.pullrequest.*` → pull_request, and `ms.vss-code.git-pullrequest-comment-event` → comment.

### Tests

- [ ] **T-SCM-AZ-1** the Azure credentials provider from `@backstage/integration` is mocked; managed identity needs no secret in config (SCM-AZ-1)
- [ ] **T-SCM-AZ-2** the PR-path cache prevents a second iterations call for an unchanged PR (SCM-AZ-2)
- [ ] **T-SCM-AZ-3** basic auth valid and invalid (SCM-AZ-3)

## 6. Local provider (development and tests only)

### Purpose

This provider lets the dev app and the end-to-end tests run against `fixtures/repos/<owner>/<name>/` without any SCM.

### Rules

- **SCM-LOC-1** MUST register only when `decisionRecords.dev.localRepos.enabled: true` **and** `NODE_ENV !== 'production'`.
- **SCM-LOC-2** MUST treat each folder `fixtures/repos/<owner>/<name>` as a repo on host `local`, with `headSha` = a hash of the file mtimes and sizes.
- **SCM-LOC-3** MUST provide a matching `UrlReaderService` factory for `local://` URLs (`readUrl` and `search`). It MUST reject paths outside the fixtures root.
- **SCM-LOC-4** MUST read activity from an optional `fixtures/repos/<owner>/<name>/.activity.json`, validated against `RepoActivity`.
- **SCM-LOC-5** MUST make `openPullRequest` write the files to `fixtures/out/<owner>/<name>/<branch>/` and return a fake URL.

### Tests

- [ ] **T-SCM-LOC-1** refused in production (SCM-LOC-1)
- [ ] **T-SCM-LOC-2** traversal outside the root is rejected (SCM-LOC-3)
- [ ] **T-SCM-LOC-3** the contract suite passes (SCM-ALL-1)

## Additional coverage tests

These tests cover MUST rules that the area test lists above do not.

- [ ] **T-SCM-COV-1** verifyWebhook uses `crypto.timingSafeEqual` (spy) and rejects unequal-length signatures without throwing (covers SCM-ALL-7)
- [ ] **T-SCM-COV-2** provider built from GHES / self-managed integration config calls the configured base URL (covers SCM-ALL-8)
- [ ] **T-SCM-COV-3** a PR touching only `src/x.ts` is not linked to any record (covers SCM-ALL-10)
- [ ] **T-SCM-COV-4** reader token scopes are documented in README and author calls fail with NotAllowedError when no author token is set (covers SCM-GL-1)
- [ ] **T-SCM-COV-5** event mapping table for GitLab (covers SCM-GL-4)
- [ ] **T-SCM-COV-6** Cloud and DC auth headers are built from the configured token type (covers SCM-BB-1)
- [ ] **T-SCM-COV-7** event mapping table for Bitbucket (covers SCM-BB-4)
- [ ] **T-SCM-COV-8** event mapping table for Azure DevOps (covers SCM-AZ-4)
- [ ] **T-SCM-COV-9** headSha changes when a fixture file changes and is stable otherwise (covers SCM-LOC-2)
- [ ] **T-SCM-COV-10** `.activity.json` is parsed; an invalid file → empty activity plus a warning (covers SCM-LOC-4)
- [ ] **T-SCM-COV-11** openPullRequest writes files under `fixtures/out/...` and returns a fake URL (covers SCM-LOC-5)

## Done when

- [ ] All five providers pass the contract suite and their own tests at 100% coverage.
- [ ] A security review checklist entry exists in `docs/design/security.md` for each provider's webhook and credentials.
