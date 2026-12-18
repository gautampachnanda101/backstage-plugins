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
> configurable rules, and shows it per service and per organisation, linked to the decision that chose it (ADR030).

## 1. Reading a CBOM

- **CBOM-READ-1** MUST accept a CycloneDX JSON document (`bomFormat: CycloneDX`) and take as assets its components of
  type `cryptographic-asset`, also those nested in other components. Anything else is refused with a message that does
  not repeat the document.
- **CBOM-READ-2** MUST give each asset its name, its type (`algorithm`, `certificate`, `protocol`, `key`, or `other`),
  and, when present, primitive, parameter set, mode, curve, NIST quantum security level, protocol version, certificate
  expiry and the places it is used (`evidence.occurrences`, with what each is used for from `additionalContext`), and
  give the document the time it was made (`metadata.timestamp`).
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

- **CBOM-RULE-4** MUST let a rule carry an `id`, a `why` and a `replacement`, and give a judged asset those of the rule
  that matched it. The built-in rules carry all three, except that acceptable assets have no replacement.
- **CBOM-RULE-5** MUST treat a status as **flagged** when its definition says so (`flagged: true`); by default
  `deprecated` and `quantum-vulnerable` are.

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
| `GET /components/:namespace/:name/file`                              | the CBOM file, as a download                                                        |
| `GET /algorithms?offset&limit`                                       | a page of asset names with their status and users                                   |
| `GET /certificates?offset&limit`                                     | a page of expiring certificates                                                     |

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

## 6. Decisions and the organisation

```yaml
cbom:
  expiryWindowDays: 60
  decisions: # for assets no record names
    - {
        names: [SHA-1],
        record: adr:default/legacy-hashing,
        components: [component:default/payments-api],
      }
```

- **CBOM-DEC-1** MUST link an asset to the ADRs and RFCs whose `crypto` front matter names it (matched as
  CBOM-RULE-2) and whose `decision-for` includes the component.
- **CBOM-DEC-2** MUST use the `cbom.decisions` entries for an asset only when no record names it, and MUST show only
  records the caller can read.
- **CBOM-ORG-1** MUST give, per owner, the components, those with no readable CBOM, the count per status, the flagged
  assets and how many of them have a decision; and the number of certificates that have expired or expire within
  `cbom.expiryWindowDays`.
- **CBOM-ORG-2** MUST list each asset name once with its worst status and the components that use it, and the expiring
  certificates soonest first, both a page at a time and only for components the caller can read.
- **CBOM-ORG-3** MUST let a reader of a component download its CBOM as it is now.

## 7. Decisions on screen and the organisation page

- **CBOM-UI-6** MUST show each asset's decisions, warn when an accepted decision chose a flagged asset, and offer a
  decision for a flagged one.
- **CBOM-UI-7** MUST propose a decision by opening a pull request through decision records, from a form filled in with
  the asset, the component and where it is used, and MUST show why when it is refused.
- **CBOM-UI-11** MUST disable "Propose a decision" when the user cannot open a pull request (BE-AUTH-11), and say why beside it as text. The user's own GitHub token is asked for without a prompt (`githubAuthApiRef`, scope `repo`, `optional`) and sent in the `X-GitHub-Token` header to decision records only, never to the CBOM backend; a user who has not signed in to GitHub sends none, and the app then needs no GitHub sign-in at all. While that is being checked, and when the check fails, the action stays unavailable.
- **CBOM-UI-8** MUST let the CBOM be downloaded.
- **CBOM-UI-9** MUST give the organisation a **Cryptography** page: components with a CBOM, flagged counts, expiring
  certificates and a line per owner that opens the owner's components.
- **CBOM-UI-10** MUST list there every algorithm with who uses it, and the certificates that expire soon, a page at a
  time.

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
- [x] **T-CBOM-RULE-4** a judged asset carries the reason and replacement of its rule, and uses and scan time are read
- [x] **T-CBOM-DEC-1** records come first and configuration fills the gaps (CBOM-DEC-1, CBOM-DEC-2)
- [x] **T-CBOM-DEC-2** one asset carries its reason, decisions and other users
- [x] **T-CBOM-ORG-1** the portfolio counts flagged, decided and expiring (CBOM-ORG-1)
- [x] **T-CBOM-ORG-2** algorithms and certificates are listed and paged (CBOM-ORG-2)
- [x] **T-CBOM-ORG-3** the file downloads (CBOM-ORG-3)
- [x] **T-CBOM-UI-6** decisions are linked, proposed and warned about (CBOM-UI-6)
- [x] **T-CBOM-UI-7** a proposal opens a pull request or says why not (CBOM-UI-7)
- [x] **T-CBOM-UI-11** the action is disabled with the reason when proposing is refused, is unavailable while checking and on error, and is offered when allowed; the GitHub token is sent to decision records only, and none is sent when it cannot be had (CBOM-UI-11)
- [x] **T-CBOM-UI-8** the CBOM downloads (CBOM-UI-8)
- [x] **T-CBOM-UI-9** the organisation is shown by owner (CBOM-UI-9)
- [x] **T-CBOM-UI-10** algorithms and certificates are listed (CBOM-UI-10)
