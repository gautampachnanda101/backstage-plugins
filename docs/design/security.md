---
id: decision-records-security
title: Decision Records — Security design & threat model
description: Trust boundaries, STRIDE threat model and controls for SCM and Confluence integrations
---

Normative decisions: [ADR009](../architecture-decisions/adr009-secure-git-activity.md),
[ADR014](../architecture-decisions/adr014-enterprise-git-security.md) (SCM) and
[ADR015](../architecture-decisions/adr015-enterprise-confluence-security.md) (Confluence).

## Trust boundaries

```text
 Browser ──(Backstage auth, CSP)──▶ Backstage frontend
                                        │ fetchApi (user token)
                                        ▼
                         decision-records-backend ──▶ Plugin DB (no secrets)
                          │   │   │
        reader identity ──┘   │   └── publisher identity ──▶ Confluence (allowlisted spaces)
                              │
        author identity ──────┘ (opt-in repos only) ──▶ SCM: GitHub / GitLab / Bitbucket / Azure
                                        ▲
                     signed webhooks ───┘ (verified, deduped, payload untrusted)
```

## Assets

- SCM and Confluence credentials
- private source and decision content
- reviewer identities
- integrity of the decision log
- the Confluence audience boundary

## STRIDE

| Threat                     | Example                                                            | Controls                                                                                                                   |
| -------------------------- | ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| **S**poofing               | Forged webhook triggers scans or fake status                       | Signature verification, delivery dedupe, and payloads that only trigger re-reads (ADR014 §4)                               |
| **T**ampering              | Repo markdown injects script or Confluence macros                  | Sanitised rendering, a logic-less template engine, and a storage-format allowlist (ADR014 §6, ADR015 §4)                   |
| **T**ampering              | Manual edits drift the Confluence mirror                           | Drift detection plus audit, and optional edit restrictions (ADR015 §5)                                                     |
| **R**epudiation            | "I didn't open that PR or publish that page"                       | `auditor` events for every write, with a PR co-author trailer or on-behalf-of mode (ADR014 §2, §8)                         |
| **I**nformation disclosure | Private-repo ADR is visible to users without repo access           | Repo-visibility mirroring that fails to deny (ADR014 §3)                                                                   |
| **I**nformation disclosure | Private ADR published to an open Confluence space                  | Private content not published by default, a space allowlist, and restriction verification that fails closed (ADR015 §3)    |
| **I**nformation disclosure | Token leaks through logs, errors or API responses                  | Secret-manager-only config, redaction, and tests (ADR014 §1, ADR015 §1)                                                    |
| **I**nformation disclosure | Private diagram source sent to a public PlantUML/Kroki service     | Only self-hosted, allowlisted renderers; public renderers refused by default (ADR016)                                      |
| **T**ampering              | Malicious SVG or Mermaid output runs script                        | Mermaid strict mode, a DOMPurify SVG profile, and SVG served with a CSP sandbox (ADR016)                                   |
| **D**enial of service      | Huge or slow diagrams exhaust renderers                            | Source and output size caps, a 10 s timeout, per-record limits and a hash cache (ADR016)                                   |
| **D**enial of service      | Webhook flood or SCM rate-limit exhaustion                         | Payload caps, bounded concurrency, circuit breakers, and per-user rate limits (ADR014 §9)                                  |
| **E**levation of privilege | Compromised Backstage pushes to `main` or deletes Confluence pages | Reader/author split, PR-only writes that respect branch protection, and a no-delete Confluence role (ADR014 §2, ADR015 §2) |
| **E**levation of privilege | SSRF through links in repo content                                 | Content URLs are never fetched, and all SCM URLs come from `@backstage/integration` (ADR014 §5)                            |

## Security test matrix (part of the 100% coverage gate)

- **Webhooks**: valid signature, invalid signature, missing signature, replayed delivery, and oversize payload, for each SCM.
- **Permissions**: allow and deny for each read and write route, with private-repo mirroring hit, miss and unresolvable cases.
- **Rendering**: an XSS corpus, a macro-injection corpus, and link-scheme filtering.
- **Secrets**: credentials never appear in logs, errors or API output (snapshot scan).
- **Confluence**: refusal of non-allowlisted spaces, refusal of private records, restrictions widened (fail-closed), drift handling, and the kill switch.
- **Diagrams**: an SVG XSS corpus, refusal of public renderers, rejection of path traversal, size and timeout limits, and cache hit and miss.
- **Credentials**: refusal of PATs in the production profile, and dual-credential rotation.
