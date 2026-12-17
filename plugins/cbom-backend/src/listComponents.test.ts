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

import { mockCredentials } from '@backstage/backend-test-utils';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { listComponents, PAGE } from './listComponents';
import { component } from './testEntities';

describe('listComponents', () => {
  it('asks for a page at a time until the catalog has no more', async () => {
    const catalog = catalogServiceMock({
      entities: Array.from({ length: PAGE + 1 }, (_, i) => component(`s${i}`)),
    });
    const spy = jest.spyOn(catalog, 'getEntities');
    const found = await listComponents(catalog, mockCredentials.service());
    expect(found).toHaveLength(PAGE + 1);
    expect(spy).toHaveBeenCalledTimes(2);
  });
});
