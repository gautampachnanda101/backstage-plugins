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
  createRouteRef,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';
import {
  EntityCardBlueprint,
  EntityContentBlueprint,
} from '@backstage/plugin-catalog-react/alpha';
import { TopologueClient, topologueApiRef } from './api/TopologueClient';
import { hasCatalogDiagram } from './hasCatalogDiagram';
import { namesWorkspace } from './namesWorkspace';
import { ArchitectureIcon } from './components/ArchitectureIcon';
import {
  loadArchitectureCard,
  loadArchitecturePage,
  loadArchitectureTab,
  loadCatalogDiagramTab,
} from './loaders';

const rootRouteRef = createRouteRef();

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
    filter: namesWorkspace,
    loader: loadArchitectureTab,
  },
});

// a System or a Domain of the catalog, drawn with Topologue: its members, relations and decisions (SPEC-13 §9)
const catalogDiagramContent = EntityContentBlueprint.make({
  name: 'catalog-diagram',
  params: {
    path: '/catalog-diagram',
    title: 'Catalog diagram',
    filter: hasCatalogDiagram,
    loader: loadCatalogDiagramTab,
  },
});

// the first picture on the overview of the entity, with a link to the tab
const architectureCard = EntityCardBlueprint.make({
  params: { filter: namesWorkspace, loader: loadArchitectureCard },
});

// the sidebar entry: every entity that names a workspace, and whether its export can be shown
const architecturePage = PageBlueprint.make({
  params: {
    path: '/architecture',
    title: 'Architecture',
    icon: <ArchitectureIcon />,
    routeRef: rootRouteRef,
    loader: loadArchitecturePage,
  },
});

/** The topologue frontend plugin. @public */
export const topologuePlugin = createFrontendPlugin({
  pluginId: 'topologue',
  routes: { root: rootRouteRef },
  extensions: [
    topologueApi,
    architectureContent,
    catalogDiagramContent,
    architectureCard,
    architecturePage,
  ],
});
