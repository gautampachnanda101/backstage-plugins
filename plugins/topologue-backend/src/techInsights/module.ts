/*
 * Copyright 2026 The Backstage Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { createBackendModule } from '@backstage/backend-plugin-api';
import { techInsightsFactRetrieversExtensionPoint } from '@backstage-community/plugin-tech-insights-node';
import { createTopologueFactRetriever } from './retriever';

/**
 * Registers the architecture fact retriever with Tech Insights (TOPO-INS-1). Add it only when Tech Insights is
 * installed; the topologue backend does not need it (TOPO-LINK-4).
 * @public
 */
export const techInsightsModuleTopologue = createBackendModule({
  pluginId: 'tech-insights',
  moduleId: 'topologue',
  register(reg) {
    reg.registerInit({
      deps: { retrievers: techInsightsFactRetrieversExtensionPoint },
      async init({ retrievers }) {
        retrievers.addFactRetrievers({
          topologueFactRetriever: createTopologueFactRetriever({}),
        });
      },
    });
  },
});
