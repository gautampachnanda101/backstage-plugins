---
id: adrs-adr021
title: "ADR021: GitHub credentials follow Backstage's integrations config"
description: The reader identity reuses integrations.github (including GitHub Apps); only the PR author identity needs its own configuration
status: accepted
date: 2026-12-02
---

> **Decision:** Reading from GitHub uses the credentials that Backstage already manages under
> `integrations.github[].apps[]` (and its webhook secret). Writing pull requests uses either the requesting
> user's own token (on-behalf-of) or a **separate, plugin-configured** GitHub App. This amends ADR014 §1–§2.

## Context

The [Backstage GitHub Apps documentation](https://backstage.io/docs/integrations/github/github-apps/) defines the
App configuration (`appId`, `clientId`, `clientSecret`, `webhookSecret`, `privateKey`, `allowedInstallationOwners`)
and states that **only one Backstage GitHub App can be installed per organisation**. Earlier decisions assumed
a second, write-capable App in the same organisation and a parallel credential block of our own.

## Decision

1. **Reader identity = Backstage's integration.** The GitHub provider obtains tokens through
   `DefaultGithubCredentialsProvider` from `@backstage/integration`. Adopters configure one App under
   `integrations.github` exactly as documented, and may use `allowedInstallationOwners`.
2. **Permissions** the reader App needs, as read-only: _Contents_, _Metadata_, _Commit statuses_ (Backstage's
   own list for reading software components), plus _Pull requests_ for review and PR metrics (ADR009).
3. **Webhook secret** is read from the integration's `webhookSecret`; no second secret is introduced.
4. **Author identity** (opening PRs) is never the Backstage integration App. It is one of:
   - **on-behalf-of**: the user's own GitHub token from their Backstage sign-in session, short-lived and never
     stored (default for GitHub); or
   - a **dedicated plugin App** configured under `decisionRecords.authoring.github.app`, with _Contents_ and
     _Pull requests_ write access on opted-in repositories only, authenticated with a small App flow in this package (SCM-GH-2a): a signed JWT, then an installation token limited to one repository. The key is a PEM, a file, or stays in Vault (SCM-GH-2b); `@octokit/auth-app` is not used, so a signer can be injected.
5. Other SCMs follow the same rule: the reader uses `integrations.<scm>` and the author identity is separate.

## Consequences

- No credential duplication; one place (`integrations`) to rotate reader credentials.
- Org owners see one Backstage App plus, optionally, one narrowly scoped authoring App.
- The `decisionRecords.identities` block of SPEC-04 §8 is reduced to `authoring` and `privacy`.

> **Update (2026-12-04):** Backstage's GitHub integration handles organisation installations only, not personal repositories. The reader therefore also accepts `integrations.github[].token` (SCM-GH-2), recommended as a fine-grained read-only token, so that personal accounts work. Organisations should still prefer the App.
