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
import {
  DEFAULT_STATUSES,
  type CbomSummary,
  type ListedAsset,
  type Portfolio,
} from '@gpachnanda/plugin-cbom-common';
import { render } from '@testing-library/react';
import { axe } from 'jest-axe';
import type { ReactElement } from 'react';
import { cbomApiRef, type CbomApi } from '../api/CbomClient';

const statuses = [
  ...DEFAULT_STATUSES,
  { id: 'house-rule', label: 'Against house rules', rank: 9 },
];

export const rsa: ListedAsset = {
  id: '1',
  name: 'RSA-2048',
  type: 'algorithm',
  primitive: 'signature',
  parameterSet: '2048',
  quantumLevel: 0,
  locations: [
    { path: 'src/auth/jwt.ts', line: 41, use: 'sign tokens' },
    { path: 'gateway.yaml' },
  ],
  status: 'quantum-vulnerable',
  why: "Shor's algorithm breaks it",
  replacement: 'ML-DSA',
  rule: 'shor-public-key',
  decisions: [],
};

export const cert: ListedAsset = {
  id: '2',
  name: 'acme.io',
  type: 'certificate',
  expires: '2027-01-01T00:00:00Z',
  locations: [],
  status: 'house-rule',
  decisions: [
    {
      entityRef: 'adr:default/certs',
      title: 'Use one certificate authority',
      status: 'accepted',
      date: '2026-04-11',
      owner: 'group:default/payments',
      source: 'record',
    },
  ],
};

export const summary: CbomSummary = {
  entityRef: 'component:default/a',
  state: 'ok',
  sourceUrl: 'https://git.acme.io/a/cbom.json',
  collectedAt: '2026-12-16T10:00:00Z',
  scannedAt: '2026-12-15T10:00:00Z',
  specVersion: '1.6',
  total: 30,
  truncated: true,
  counts: { 'quantum-vulnerable': 29, 'house-rule': 1 },
};

export const portfolio: Portfolio = {
  statuses,
  expiring: 1,
  expiryWindowDays: 60,
  owners: [
    {
      owner: 'group:default/payments',
      components: 3,
      unreadable: 1,
      total: 5,
      counts: { 'quantum-vulnerable': 3, acceptable: 2 },
      flagged: 3,
      decided: 1,
    },
    {
      owner: 'unowned',
      components: 1,
      unreadable: 1,
      total: 0,
      counts: {},
      flagged: 0,
      decided: 0,
    },
  ],
};

export const makeApi = (over: Partial<CbomApi> = {}): CbomApi => ({
  statuses: async () => statuses,
  summary: async () => summary,
  assets: async () => ({ items: [rsa, cert], total: 30 }),
  asset: async (_component, id) => ({
    ...(id === '1' ? rsa : cert),
    alsoUsedBy: id === '1' ? ['component:default/b'] : [],
  }),
  file: async () => new Blob(['{}']),
  portfolio: async () => portfolio,
  ownerComponents: async () => ({ items: [summary], total: 1 }),
  algorithms: async () => ({
    items: [
      {
        name: 'RSA-2048',
        status: 'quantum-vulnerable',
        components: ['component:default/a', 'component:default/b'],
      },
    ],
    total: 1,
  }),
  certificates: async () => ({
    items: [
      {
        entityRef: 'component:default/a',
        assetId: '2',
        name: 'old.acme.io',
        expires: '2020-01-01T00:00:00Z',
      },
      {
        entityRef: 'component:default/a',
        assetId: '3',
        name: 'new.acme.io',
        expires: '2099-01-01T00:00:00Z',
      },
    ],
    total: 2,
  }),
  canPropose: async () => ({ canPropose: true }),
  propose: async () => 'https://git.acme.io/pull/1',
  ...over,
});

export const renderWith = (ui: ReactElement, api: CbomApi, at = '/') =>
  render(
    wrapInTestApp(
      <TestApiProvider apis={[[cbomApiRef, api]]}>{ui}</TestApiProvider>,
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
