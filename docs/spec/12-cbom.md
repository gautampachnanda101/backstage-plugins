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
> configurable rules, and shows it per service and per organisation, linked to the decision that chose it (ADR030). The
> screens and the links to decisions are added with their code (M10).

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

## 3. Collecting

```yaml
cbom:
  defaultPath: cbom.json # looked for beside the component's source
  schedule: { frequency: { minutes: 30 }, timeout: { minutes: 10 } }
  maxBytes: 5242880
  statuses: [] # { id, label, rank }; replaces the built-in ones
  rules: [] # CBOM-RULE-1; replaces the built-in ones
```

- **CBOM-COL-1** MUST, on the schedule, read the CBOM of every catalog Component, a page of the catalog at a time: from
  the `cbom.backstage.io/location` annotation when it is set (a URL, or a path below the component's source location),
  else `defaultPath` below the source location. Files are read through `UrlReaderService` only.
- **CBOM-COL-2** MUST record a component's state as `ok`, `missing` (no source location, or no file), `invalid` (too
  large, or not a CycloneDX JSON document) or `error` (it could not be read; the assets read before are kept). A stored
  message MUST NOT repeat the file's content or a credential.
- **CBOM-COL-3** MUST read a file again only when its etag changed or the rules or statuses did, and MUST forget
  components that left the catalog.
- **CBOM-COL-4** MUST refuse a relative path that leaves the source location, and a rule that names an unknown status
  MUST stop the plugin at startup.
- **CBOM-COL-5** MUST read a component's CBOM when the component, its assets or one asset is first asked for and it was
  never collected, so a new component does not wait for the schedule. The portfolio does not read files.

## 4. API

Every route needs a signed-in user, and shows a component only to someone who can read it in the catalog.

| Route                                                                | Returns                                                                             |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `GET /statuses`                                                      | the statuses, worst first                                                           |
| `GET /components/:namespace/:name`                                   | state, when it was collected, the CBOM's address and the count per status           |
| `GET /components/:namespace/:name/assets?status&type&q&offset&limit` | a page of assets, worst first; `limit` at most 100                                  |
| `GET /components/:namespace/:name/assets/:id`                        | one asset                                                                           |
| `GET /portfolio`                                                     | per owner: its components, how many have no readable CBOM, and the count per status |
| `GET /portfolio/components?owner&offset&limit`                       | a page of that owner's components with their state and counts                       |

- **CBOM-API-1** MUST answer 404 for a component the caller cannot read, the same as for one that does not exist.
- **CBOM-API-2** MUST paginate every list, and MUST NOT return a query string or user information of a CBOM's address.

## 5. The Cryptography tab

`@gpachnanda/plugin-cbom` adds a **Cryptography** tab to every Component.

- **CBOM-UI-1** MUST show the number of assets, the count per status, and a proportion bar with a sentence that says the
  same, with when the CBOM was collected and its CycloneDX version.
- **CBOM-UI-2** MUST list the assets worst status first, a page at a time, filterable by status, by type and by name,
  and say how many match.
- **CBOM-UI-3** MUST open one asset with every property kept for it and each place it is used, at an address that can
  be shared (`?asset=<id>`).
- **CBOM-UI-4** MUST say why there is nothing to show: no file (and how to add one), a file that is not a CBOM, or one
  that could not be read (with the assets read before).
- **CBOM-UI-5** MUST show a status as its configured label with a symbol, never by colour alone (ADR017).

## Tests

- [x] **T-CBOM-READ-1** assets are found, nested ones too, and a document that is not CycloneDX is refused
- [x] **T-CBOM-READ-2** every field is read, and a key's value is not kept
- [x] **T-CBOM-READ-3** assets, places and texts are bounded
- [x] **T-CBOM-RULE-1** the first matching rule wins, on every condition
- [x] **T-CBOM-RULE-2** names match the parts of composite names only
- [x] **T-CBOM-RULE-3** the default rules judge well-known assets
- [x] **T-CBOM-COL-1** the annotation and the default path are read, with every state (CBOM-COL-1, CBOM-COL-2)
- [x] **T-CBOM-COL-3** an unchanged file is not read again, a rule change reads it again, gone components are forgotten (CBOM-COL-3)
- [x] **T-CBOM-COL-4** a path cannot leave the source location, and an unknown status stops startup (CBOM-COL-4)
- [x] **T-CBOM-COL-5** a component never collected is read when first asked for, once (CBOM-COL-5)
- [x] **T-CBOM-API-1** a component the caller cannot read is a 404 (CBOM-API-1)
- [x] **T-CBOM-API-2** lists are filtered and paginated, and addresses carry no secret (CBOM-API-2)
- [x] **T-CBOM-UI-1** tiles, bar and sentence agree, with no accessibility violations (CBOM-UI-1, CBOM-UI-5)
- [x] **T-CBOM-UI-2** assets are filtered and paged (CBOM-UI-2)
- [x] **T-CBOM-UI-3** an asset opens with its places (CBOM-UI-3)
- [x] **T-CBOM-UI-5** in a browser the tab passes axe in light, dark and forced colours at 320 and 1440 px (ADR017)
- [x] **T-CBOM-UI-4** every state without assets explains itself (CBOM-UI-4)
