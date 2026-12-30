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

import { catalogApiRef } from '@backstage/plugin-catalog-react';
import {
  ApiBlueprint,
  createFrontendPlugin,
  discoveryApiRef,
  fetchApiRef,
} from '@backstage/frontend-plugin-api';
import { EntityContentBlueprint } from '@backstage/plugin-catalog-react/alpha';
import { TopologueClient, topologueApiRef } from './api/TopologueClient';
import { loadArchitectureTab } from './loaders';

const topologueApi = ApiBlueprint.make({
  params: defineParams =>
    defineParams({
      api: topologueApiRef,
      deps: {
        discoveryApi: discoveryApiRef,
        fetchApi: fetchApiRef,
        catalogApi: catalogApiRef,
      },
      factory: ({ discoveryApi, fetchApi, catalogApi }) =>
        new TopologueClient({ discoveryApi, fetchApi, catalogApi }),
    }),
});

const architectureContent = EntityContentBlueprint.make({
  params: {
    path: '/architecture',
    title: 'Architecture',
    filter: 'kind:component,system,domain',
    loader: loadArchitectureTab,
  },
});

/** The topologue frontend plugin. @public */
export const topologuePlugin = createFrontendPlugin({
  pluginId: 'topologue',
  extensions: [topologueApi, architectureContent],
});
