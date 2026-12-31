# @gpachnanda/plugin-cbom-backend

## 0.1.2

### Patch Changes

- 333203b: Point each package's page on npm at the user guide: a link at the top of the readme.
- Updated dependencies [333203b]
  - @gpachnanda/plugin-cbom-common@0.1.1

## 0.1.1

### Patch Changes

- a9fa280: build against Backstage 1.58.0. The three backend packages now depend on `@backstage/plugin-catalog-node` 4, which Backstage 1.58 uses, so install them in an app on Backstage 1.58.

## 0.1.0

### Minor Changes

- af12668: Collect each component's CycloneDX cryptography bill of materials and serve it: a component's summary, its assets a
  page at a time, and an organisation portfolio by owning team.
- af12668: Link cryptographic assets to the decisions that chose them, propose a decision for a flagged one, download a CBOM, and
  add an organisation page: by owner, by algorithm and expiring certificates.

### Patch Changes

- Updated dependencies [af12668]
- Updated dependencies [b7bebcd]
- Updated dependencies [af12668]
  - @gpachnanda/plugin-cbom-common@0.1.0
