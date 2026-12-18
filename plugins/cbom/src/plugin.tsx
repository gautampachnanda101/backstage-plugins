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

import {
  ApiBlueprint,
  createFrontendPlugin,
  createRouteRef,
  discoveryApiRef,
  fetchApiRef,
  githubAuthApiRef,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';
import { EntityContentBlueprint } from '@backstage/plugin-catalog-react/alpha';
import { CbomClient, cbomApiRef } from './api/CbomClient';
import { CbomIcon } from './components/CbomIcon';
import { loadCryptographyTab, loadPortfolioPage } from './loaders';

const rootRouteRef = createRouteRef();

const cbomApi = ApiBlueprint.make({
  params: defineParams =>
    defineParams({
      api: cbomApiRef,
      deps: {
        discoveryApi: discoveryApiRef,
        fetchApi: fetchApiRef,
        githubAuthApi: githubAuthApiRef,
      },
      factory: ({ discoveryApi, fetchApi, githubAuthApi }) =>
        new CbomClient({ discoveryApi, fetchApi, githubAuthApi }),
    }),
});

const cryptographyContent = EntityContentBlueprint.make({
  params: {
    path: '/cryptography',
    title: 'Cryptography',
    filter: 'kind:component',
    loader: loadCryptographyTab,
  },
});

const portfolioPage = PageBlueprint.make({
  params: {
    path: '/cryptography',
    title: 'Cryptography',
    icon: <CbomIcon />,
    routeRef: rootRouteRef,
    loader: loadPortfolioPage,
  },
});

/** The cbom frontend plugin. @public */
export const cbomPlugin = createFrontendPlugin({
  pluginId: 'cbom',
  routes: { root: rootRouteRef },
  extensions: [cbomApi, cryptographyContent, portfolioPage],
});
