---
id: adrs-adr030
title: 'ADR030: Show each service’s cryptography from its CycloneDX CBOM, linked to the decisions behind it'
description: A separate cbom plugin that reads CycloneDX cryptographic assets, judges them by configurable rules and links them to ADRs
status: accepted
date: 2026-12-16
---

> **Decision:** A new `cbom` plugin, usable without the decision-records plugins, reads each service's CycloneDX
> cryptography bill of materials (CBOM), gives every asset a status from configurable rules, and shows it on a service
> tab, an asset page and an organisation portfolio. When ADRs are installed, each asset links to the decision that chose
> it. The plugin does not scan code: CI does, with CBOMkit or any tool that writes CycloneDX.

## Context

Teams need to know which algorithms, keys, certificates and protocols their services use, above all ahead of the move
to post-quantum cryptography. CycloneDX 1.6 describes these as `cryptographic-asset` components, and CBOMkit (PQCA)
generates them. No Backstage plugin that shows a CBOM was found (searched 2026-12-16), and Dependency-Track's support
for cryptographic assets was still an open request.

## Options considered

1. **Send people to CBOMkit's viewer.** Nothing to build, but it shows one file at a time, knows nothing of owners,
   and cannot say which services have no CBOM.
2. **Part of the decision-records plugins.** Fewer packages, but teams would have to adopt decision records to see
   their cryptography.
3. **A separate `cbom` plugin that links to decisions when they exist.**

## Decision

Option 3.

- **Source.** A file in the service's repository (`cbom.json` by default), or the path or URL the component names in
  `cbom.backstage.io/location`, such as a CI release asset. It is read through Backstage's `UrlReaderService`, so the
  integrations and `backend.reading.allow` apply and no new credential is needed.
- **Judgement is data.** Statuses and the rules that give them have built-in defaults and can be replaced in
  configuration (ADR018).
- **Links to decisions.** An ADR lists the assets it decides on in its front matter; configuration fills gaps. The ADR
  wins when both name an asset.
- **Key material is never kept.** A CBOM can carry a secret's value; it is dropped on reading.

## Consequences

- Services without a CBOM are shown as such. No finding and no file are different things.
- Status is only as good as the CBOM and the rules: the plugin reports what a scanner found, not what is in the code.
- Four packages to publish and maintain.
