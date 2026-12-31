# @gpachnanda/plugin-cbom-common

Reads a [CycloneDX](https://cyclonedx.org) cryptography bill of materials (CBOM) and judges each asset in it. It is
the shared part of the `cbom` plugin; the backend and the screens are still to come.

> **User guide:** how to install, set up and use this plugin is in the [user guide](https://gautampachnanda101.github.io/backstage-plugins/user-guide/cryptography/), and the other plugins are listed [there](https://gautampachnanda101.github.io/backstage-plugins/user-guide/).

```ts
import { assetStatus, parseCbom } from '@gpachnanda/plugin-cbom-common';

const { assets } = parseCbom(JSON.parse(cbomJson));
const judged = assets.map(asset => ({ ...asset, status: assetStatus(asset) }));
```

The built-in statuses are deprecated, quantum-vulnerable, not assessed and acceptable. Both statuses and rules are
data (`DEFAULT_STATUSES`, `DEFAULT_RULES`), so they can be replaced. A key's value is never read from the document.
