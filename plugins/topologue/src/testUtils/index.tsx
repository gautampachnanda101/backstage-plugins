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

import { TestApiProvider, wrapInTestApp } from '@backstage/test-utils';
import { entityRouteRef } from '@backstage/plugin-catalog-react';
import type {
  ExportSummary,
  SvgText,
} from '@gpachnanda/plugin-topologue-common';
import { render } from '@testing-library/react';
import { axe } from 'jest-axe';
import type { ReactElement } from 'react';
import { topologueApiRef, type TopologueApi } from '../api/TopologueClient';

export const UUID = '3f2c9a1e-7b1d-4c55-9a0e-2f6d8f1c0a11';

export const summary: ExportSummary = {
  entityRef: 'component:default/shop',
  state: 'ok',
  location: 'https://git.acme.io/shop/architecture/manifest.json',
  workspace: { id: 'shop', uuid: UUID, title: 'Shop' },
  toolVersion: '0.9.0',
  formats: ['svg', 'md'],
  files: [
    { format: 'svg', path: 'landscape.svg' },
    { format: 'svg', path: 'containers/shop.svg' },
    { format: 'md', path: 'shop.md' },
  ],
  source: 'current',
  collectedAt: '2026-12-30T10:00:00Z',
};

/** A picture as `topo export` writes it: two boxes, one line, a title and a description. */
export const svg =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100" width="200" height="100" role="img" aria-labelledby="t d">' +
  '<title id="t">Shop landscape</title><desc id="d">Two boxes and a line</desc>' +
  '<g class="node" data-id="n0" data-path="shop.web"><title>Web shop</title><rect x="5" y="5" width="60" height="30"/><text x="10" y="25">Web shop</text></g>' +
  '<g class="node" data-id="n1" data-path="shop.orders"><title>Orders</title><rect x="120" y="5" width="60" height="30"/><text x="125" y="25">Orders</text></g>' +
  '<g class="edge" data-from="n0" data-to="n1"><title>Web shop to Orders: places an order</title><path d="M65 20 L120 20"/></g>' +
  '</svg>';

const text: SvgText = {
  title: 'Shop landscape',
  description: 'Two boxes and a line',
  elements: [
    { id: 'n0', path: 'shop.web', label: 'Web shop' },
    { id: 'n1', path: 'shop.orders', label: 'Orders' },
  ],
  connections: [{ from: 'Web shop', to: 'Orders', label: 'places an order' }],
};

export const makeApi = (over: Partial<TopologueApi> = {}): TopologueApi => ({
  workspaces: async () => ({
    items: [
      summary,
      {
        ...summary,
        entityRef: 'component:default/basket',
        workspace: { id: 'basket', title: 'Basket' },
        source: 'out-of-date',
      },
      {
        entityRef: 'system:default/legacy',
        state: 'no-export',
      },
    ],
    total: 30,
    offset: 0,
    limit: 25,
  }),
  summary: async () => summary,
  picture: async () => svg,
  text: async () => text,
  diagram: async () => ({
    text: 'workspace catalog-shop "Shop"\n',
    svg,
    problems: [],
    leftOut: 0,
    renderer: 'available',
  }),
  hasCryptography: async () => true,
  entitiesByPath: async () => ({ 'shop.orders': 'component:default/orders' }),
  ...over,
});

export const renderWith = (ui: ReactElement, api: TopologueApi, at: string) =>
  render(
    wrapInTestApp(
      <TestApiProvider apis={[[topologueApiRef, api]]}>{ui}</TestApiProvider>,
      {
        routeEntries: [at],
        mountedRoutes: {
          '/catalog/:namespace/:kind/:name': entityRouteRef,
        },
      },
    ),
  );

export const passesAxe = async (container: HTMLElement) =>
  expect(await axe(container)).toHaveNoViolations();
