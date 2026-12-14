---
id: adrs-adr014
title: 'ADR014: Enterprise-grade security for SCM integration'
description: Credential, network, webhook, authorization, data and supply-chain controls that enterprise security teams expect
status: accepted
date: 2026-12-02
---

**Amended by [ADR021](adr021-github-credentials-follow-backstage.md):** GitHub reader credentials are Backstage's `integrations.github` App; the authoring identity is on-behalf-of or a separate plugin App.

> **Decision:** Enterprise SCM security: short-lived scoped credentials, read/write split, PR-only writes, visibility mirroring, verified webhooks.

## Context

ADR009 set a secure baseline for collecting git activity. Enterprise adopters,
however, run the plugin against private source code under audit regimes such as
SOC 2, ISO 27001, PCI and regulatory change control. Their security reviews will
ask how credentials are issued, rotated and scoped. They will ask what an
attacker can do with a compromised Backstage instance, whether private-repo
content can leak to users who lack SCM access, and how every write is
attributed and audited.

This ADR **extends ADR009**. Where the two overlap, this ADR wins.

## Decision

### 1. Credentials: short-lived, scoped, never personal

| SCM                   | Default credential                                                              | Notes                                                                                                                             |
| --------------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| GitHub / GHES         | **GitHub App** installation tokens (1 h TTL)                                    | Two apps, see §2. The app JWT can be signed through **KMS / Vault Transit**, so the private key never sits on the Backstage host. |
| GitLab / self-managed | Group access token **or** OIDC-exchanged token                                  | Rotated automatically, with expiry enforced at ≤ 90 days.                                                                         |
| Bitbucket Cloud / DC  | Workspace or project access token                                               | Rotated. DC supports HTTP access tokens with repo-read scope.                                                                     |
| Azure DevOps / Server | **Workload identity federation** (Entra ID service principal, no client secret) | Falls back to a managed identity, and never to PATs.                                                                              |

- Personal access tokens are **unsupported in production docs**. They are allowed
  only in the `dev` profile, and a startup warning is logged when one is used.
- Secrets are referenced only through Backstage config substitution, which is
  backed by Vault, AWS Secrets Manager, GCP Secret Manager or Azure Key Vault.
  They are never stored in the plugin DB, never returned by any API, never sent
  to the frontend, and redacted from logs and errors.
- Rotation is supported with **dual credentials** (old and new both valid during
  the overlap), so it causes no downtime.

### 2. Least privilege, split by duty

- **Reader identity**, used by scanners and git activity collection:
  `contents:read`, `pull_requests:read`, `metadata:read`. It has no write scopes,
  ever.
- **Author identity**, enabled only when `pr` authoring is on: `contents:write`
  and `pull_requests:write`, installed **only on repos that have opted in**,
  i.e. central architecture repos and repos listed in config.
- **The author identity never pushes to a protected or default branch.** It
  creates a branch and opens a PR. Branch protection, required reviews,
  CODEOWNERS and signed-commit rules are respected and never bypassed.
- **Attribution.** PRs are authored by the app and carry the requesting
  Backstage user in the PR body and a `Co-authored-by` trailer. Alternatively,
  orgs can choose **on-behalf-of mode**: the user's own SCM OAuth token comes
  from the Backstage auth session, is short-lived and is never persisted.

### 3. Authorization: never show more than SCM would

- Every read API passes through the Backstage **permission framework**, with
  conditional rules so policies can filter by org, repo, kind and status.
- **Repo-visibility mirroring.** Content and metrics from a private repo are
  shown only to users who can read that repo in the SCM. Membership is resolved
  through the catalog and the SCM org/team sync, and cached with a short TTL.
  Unresolvable access is treated as **deny**.
- **The metrics follow the catalog.** The figures are computed once, with the
  service's own credentials. A record or component appears in a metrics list,
  or on its own record routes, only when the catalog shows it to the caller
  (spec BE-VIS-1). The figures per organisation are aggregates and can still
  count what a caller cannot see. A catalog failure fails the request.
- Writes (create, update, publish, org admin, template admin) each need an
  explicit permission. Org admin is denied by default.

### 4. Webhooks

- Each SCM's signature is verified: HMAC-SHA256 with constant-time compare for
  GitHub and Bitbucket, the secret token for GitLab, and basic-auth plus a shared
  secret for Azure. Unsigned or invalid deliveries are rejected with **401** and
  counted.
- **Replay protection**: a delivery-id dedupe store and a timestamp window where
  the SCM provides one.
- Payloads are size-capped, and parsing is schema-validated with zod.
- An optional SCM IP allowlist is available. Webhook secrets support dual-secret
  rotation.
- A webhook only **triggers a re-read through the reader identity**. Payload
  contents are never trusted as data.

### 5. Network

- Self-hosted SCMs are supported (GHES, GitLab self-managed, Bitbucket DC,
  Azure DevOps Server), along with custom CA bundles, mTLS client certs and an
  HTTP(S) proxy.
- Egress goes only to configured SCM and Confluence hosts. All SCM URLs are
  built through `@backstage/integration`. No URL from repo content is ever
  fetched (SSRF guard).

### 6. Untrusted repo content

- Markdown is rendered with **sanitisation** (rehype-sanitize allowlist). There
  is no raw HTML, no `javascript:` URLs, and only the CSP's allowlisted images
  and links.
- Templates are rendered with a **logic-less** engine: no `eval`, no JS
  execution, no filesystem access.
- The YAML in `.backstage/decisions.yaml` is parsed in safe mode (no custom
  tags), with size and depth limits, and validated against a JSON Schema.
- Frontmatter refs are validated as entity refs before they are used.

### 7. Data protection

- What is stored: metadata and counts only. Comment bodies, diff content and
  emails are never stored. Identities are stored as catalog user refs, or as
  salted hashes of SCM logins.
- Retention is configurable (default 400 days for activity rows). An erasure
  endpoint exists for subject requests.
- The DB holds no secrets, and DB-level encryption at rest relies on the
  platform.

### 8. Audit

- Every write (PR open, record draft or export, publish, org or template
  change, credential rotation event) emits a Backstage **`auditor`** event with
  actor, action, target, result and SCM request id. Events can be forwarded to a
  SIEM.
- Every read of content from private repos is optionally auditable (off by
  default, for volume reasons).

### 9. Resilience and abuse

- Concurrency is bounded per host. Clients honour rate-limit headers and use
  circuit breakers.
- Authoring endpoints are rate-limited per user.
- A failure in one SCM never blocks the others.

### 10. Supply chain and assurance

- Minimal dependencies, pinned through the lockfile, with provenance attached
  when published to npm.
- CodeQL, dependency review, Trivy (vulnerabilities, secrets, misconfigurations) and
  `yarn npm audit` run in CI, and Gitleaks scans the whole git history for secrets.
  An SBOM is published with each release.
- A threat model (STRIDE) is kept in `docs/design/security.md`, and security
  tests are part of the 100% coverage gate (ADR010): signature failures, replay,
  permission denial, sanitisation and secret redaction.
- `SECURITY.md` explains how to report a vulnerability privately, and what to expect in reply.

## Consequences

- Setup is more involved: up to two GitHub Apps, plus federation for Azure.
  Docs ship step-by-step guides and a `decision-records doctor` health check
  that reports over-privileged credentials.
- Repo-visibility mirroring adds an access check to reads. It is cached and
  batched to respect ADR011.
- PAT-based quick starts exist only for local development.
