# Demo image: read the demo repositories

The steps that only the demo image runs, after the guides of the plugins it includes. They are not part of the user
guide. The demo's components point at repositories that are folders in the image (`local://`), which no stock
Backstage can read. Plugins that read a repository through Backstage's URL reader, such as the cryptography
plugin, need this reader to see their files. A real deployment reads GitHub and does not need it.

```ts consumer-edit file="packages/backend/src/index.ts" before="import { createBackend }"
import { localUrlReaderService } from '@gpachnanda/plugin-catalog-backend-module-decision-records';
```

```ts consumer-edit file="packages/backend/src/index.ts" before="backend.start();"
// Demo only: read the demo repositories, which are folders in the image
backend.add(localUrlReaderService);
```
