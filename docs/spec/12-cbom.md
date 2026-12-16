---
id: SPEC-12
title: Cryptography bill of materials
package: '@gpachnanda/plugin-cbom-common'
depends_on: [SPEC-00]
adrs: [ADR030, ADR017, ADR018, ADR011]
milestone: M10
req_prefix: CBOM
---

# SPEC-12 · Cryptography bill of materials

> **Summary:** The `cbom` plugin reads a service's CycloneDX CBOM, gives each cryptographic asset a status from
> configurable rules, and shows it per service and per organisation, linked to the decision that chose it (ADR030). This
> version of the spec covers reading and judging. The backend and the screens are added with their code (M10).

## 1. Reading a CBOM

- **CBOM-READ-1** MUST accept a CycloneDX JSON document (`bomFormat: CycloneDX`) and take as assets its components of
  type `cryptographic-asset`, also those nested in other components. Anything else is refused with a message that does
  not repeat the document.
- **CBOM-READ-2** MUST give each asset its name, its type (`algorithm`, `certificate`, `protocol`, `key`, or `other`),
  and, when present, primitive, parameter set, mode, curve, NIST quantum security level, protocol version, certificate
  expiry and the places it is used (`evidence.occurrences`).
- **CBOM-READ-3** MUST NOT keep key material: of `relatedCryptoMaterialProperties` nothing but the fields above is read.
- **CBOM-READ-4** MUST bound what it keeps: at most 5000 assets (and say the list was cut), 20 places per asset and 200
  characters per text.

## 2. Judging an asset

- **CBOM-RULE-1** MUST give each asset the status of the first rule that matches it, and `not-assessed` when none does.
  A rule matches when every condition it names holds: `names`, `assetTypes`, `primitives`, `modes`, `maxQuantumLevel`
  (the asset's level is at most this) and `versionBelow`.
- **CBOM-RULE-2** MUST match `names` against each part of a composite name (split at `with`, `_` and `+`), ignoring
  case. A part matches when it is the name, or the name followed by punctuation, by a version (`TLSv1.2`) or, after a
  name that ends in a letter, by a size (`RSA2048`). So `RSA` matches `SHA256withRSA` and `RSA-2048`, and `DES` does not
  match `3DES`. `versionBelow` compares the stated version, else the one the name ends with.
- **CBOM-RULE-3** MUST ship default statuses and rules: `deprecated` (broken or withdrawn algorithms, ECB mode, TLS and
  SSL below 1.2), then `quantum-vulnerable` (public-key algorithms that Shor's algorithm breaks), then `acceptable`.
  Both statuses and rules are data that configuration can replace.

## Tests

- [x] **T-CBOM-READ-1** assets are found, nested ones too, and a document that is not CycloneDX is refused
- [x] **T-CBOM-READ-2** every field is read, and a key's value is not kept
- [x] **T-CBOM-READ-3** assets, places and texts are bounded
- [x] **T-CBOM-RULE-1** the first matching rule wins, on every condition
- [x] **T-CBOM-RULE-2** names match the parts of composite names only
- [x] **T-CBOM-RULE-3** the default rules judge well-known assets
