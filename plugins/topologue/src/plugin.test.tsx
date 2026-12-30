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
import { TopologueClient } from './api/TopologueClient';
import { ArchitectureTab } from './components/ArchitectureTab';
import plugin from './index';
import { loadArchitectureTab } from './loaders';

describe('topologue frontend plugin', () => {
  it('adds an Architecture tab at /architecture', async () => {
    const tab = createExtensionTester(
      plugin.getExtension('entity-content:topologue') as never,
    );
    expect(tab.get(coreExtensionData.routePath)).toBe('/architecture');
    expect((await loadArchitectureTab()).type).toBe(ArchitectureTab);
  });

  it('provides the client of the topologue backend', () => {
    const api = createExtensionTester(
      plugin.getExtension('api:topologue') as never,
    ).get(ApiBlueprint.dataRefs.factory) as unknown as {
      factory(deps: object): unknown;
    };
    expect(api.factory({ discoveryApi: {}, fetchApi: {}, catalogApi: {} })).toBeInstanceOf(
      TopologueClient,
    );
  });
});
