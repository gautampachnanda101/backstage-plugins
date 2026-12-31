import { createBackend } from '@backstage/backend-defaults';
import { localUrlReaderService } from '@gpachnanda/plugin-catalog-backend-module-decision-records';

const backend = createBackend();

// Dev only: lets the plugins that read repositories (todo, adr, linguist) use the local demo repos.
backend.add(localUrlReaderService);

backend.add(import('@backstage/plugin-auth-backend'));
backend.add(import('@backstage/plugin-auth-backend-module-guest-provider'));
backend.add(import('@backstage/plugin-catalog-backend'));
backend.add(import('@backstage/plugin-permission-backend'));
backend.add(
  import('@backstage/plugin-permission-backend-module-allow-all-policy'),
);

backend.add(import('@backstage/plugin-search-backend'));
backend.add(import('@backstage/plugin-search-backend-module-catalog'));
backend.add(import('@backstage/plugin-search-backend-module-techdocs'));
backend.add(
  import('@gpachnanda/plugin-search-backend-module-decision-records'),
);
backend.add(
  import('@gpachnanda/plugin-decision-records-backend-module-confluence'),
);
backend.add(
  import('@gpachnanda/plugin-decision-records-backend-module-diagram-renderer'),
);
backend.add(import('@backstage/plugin-techdocs-backend'));

// DevTools: the Backstage version, and the installed versions of the plugins (devTools in app-config.yaml)
backend.add(import('@backstage/plugin-devtools-backend'));

// Community plugins shown next to ours in the demo
backend.add(import('@backstage-community/plugin-todo-backend'));
backend.add(import('@backstage-community/plugin-announcements-backend'));
backend.add(import('@backstage-community/plugin-entity-feedback-backend'));
backend.add(import('@backstage-community/plugin-linguist-backend'));
backend.add(import('@backstage-community/plugin-playlist-backend'));
backend.add(import('@backstage-community/plugin-badges-backend'));
backend.add(import('@backstage-community/plugin-adr-backend'));
backend.add(import('@backstage-community/plugin-explore-backend'));
// Tech Insights: facts about entities (collected on a schedule) and the checks that judge them
backend.add(import('@backstage-community/plugin-tech-insights-backend'));
backend.add(
  import('@gpachnanda/plugin-tech-insights-backend-module-decision-records'),
);
backend.add(
  import('@backstage-community/plugin-tech-insights-backend-module-jsonfc'),
);

// The organisation tree, its own plugin: decision records read it, and so can other plugins
backend.add(import('@gpachnanda/plugin-org-units-backend'));

// The decision-records suite
backend.add(
  import('@gpachnanda/plugin-catalog-backend-module-decision-records'),
);
backend.add(import('@gpachnanda/plugin-decision-records-backend'));
backend.add(import('@gpachnanda/plugin-cbom-backend'));
backend.add(import('@gpachnanda/plugin-topologue-backend'));
// What the architecture exports tell Tech Insights and search, each added only because those plugins are here (TOPO-LINK-4)
backend.add(import('@gpachnanda/plugin-topologue-backend/tech-insights'));
backend.add(import('@gpachnanda/plugin-topologue-backend/search'));

backend.start();
