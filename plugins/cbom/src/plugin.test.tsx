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
  coreExtensionData,
} from '@backstage/frontend-plugin-api';
import { createExtensionTester } from '@backstage/frontend-test-utils';
import { render } from '@testing-library/react';
import { CbomClient } from './api/CbomClient';
import { CryptographyTab } from './components/CryptographyTab';
import { CbomIcon } from './components/CbomIcon';
import { PortfolioPage } from './components/PortfolioPage';
import plugin from './index';
import { loadCryptographyTab, loadPortfolioPage } from './loaders';

describe('cbom frontend plugin', () => {
  it('adds a Cryptography tab at /cryptography', async () => {
    const tab = createExtensionTester(
      plugin.getExtension('entity-content:cbom') as never,
    );
    expect(tab.get(coreExtensionData.routePath)).toBe('/cryptography');
    expect((await loadCryptographyTab()).type).toBe(CryptographyTab);
  });

  it('adds the organisation page at /cryptography, with its icon', async () => {
    const page = createExtensionTester(
      plugin.getExtension('page:cbom') as never,
    );
    expect(page.get(coreExtensionData.routePath)).toBe('/cryptography');
    expect((await loadPortfolioPage()).type).toBe(PortfolioPage);
    expect(render(<CbomIcon />).container.querySelector('svg')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
  });

  it('provides the client of the cbom backend', () => {
    const api = createExtensionTester(
      plugin.getExtension('api:cbom') as never,
    ).get(ApiBlueprint.dataRefs.factory) as unknown as {
      factory(deps: object): unknown;
    };
    expect(api.factory({ discoveryApi: {}, fetchApi: {} })).toBeInstanceOf(
      CbomClient,
    );
  });
});
