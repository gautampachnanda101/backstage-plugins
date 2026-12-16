# @gpachnanda/plugin-cbom-common

Reads a [CycloneDX](https://cyclonedx.org) cryptography bill of materials (CBOM) and judges each asset in it. It is
the shared part of the `cbom` plugin; the backend and the screens are still to come.

```ts
import { assetStatus, parseCbom } from '@gpachnanda/plugin-cbom-common';

const { assets } = parseCbom(JSON.parse(cbomJson));
const judged = assets.map(asset => ({ ...asset, status: assetStatus(asset) }));
```

The built-in statuses are deprecated, quantum-vulnerable, not assessed and acceptable. Both statuses and rules are
data (`DEFAULT_STATUSES`, `DEFAULT_RULES`), so they can be replaced. A key's value is never read from the document.
