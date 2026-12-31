# Demo image: Topologue with Tech Insights and search

The steps that only the demo image runs, after the guides of the plugins it includes. They are not part of the user
guide: a real deployment adds each module only when it has the plugin the module feeds (see
[Architecture with Tech Insights, search and organisation units](../../docs/user-guide/topologue-integrations.md)).
The demo has Tech Insights and search, so it shows both. The settings, the fact retriever and the two checks, come
from the demo's `app-config.yaml`.

```ts consumer-edit file="packages/backend/src/index.ts" before="backend.start();"
// Demo only: the architecture facts and checks for Tech Insights, and the architecture documents for search
backend.add(import('@gpachnanda/plugin-topologue-backend/tech-insights'));
backend.add(import('@gpachnanda/plugin-topologue-backend/search'));
```
