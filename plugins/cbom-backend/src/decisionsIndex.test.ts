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
import type { Entity } from '@backstage/catalog-model';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { Decisions } from './decisions';
import { PAGE } from './listComponents';

const record = (name: string, spec: object): Entity => ({
  apiVersion: 'decisions.backstage.io/v1alpha1',
  kind: 'RFC',
  metadata: { name },
  spec: { ...spec },
});

describe('Decisions', () => {
  it('reads every page of records and copes with what is missing or odd', async () => {
    const catalog = catalogServiceMock({
      entities: [
        ...Array.from({ length: PAGE }, (_, i) =>
          record(`r${i}`, { crypto: ['MD4'] }),
        ),
        record('last', {
          crypto: ['AES', 7],
          decisionFor: ['a'],
          status: 3,
        }),
      ],
    });
    const spy = jest.spyOn(catalog, 'getEntities');
    const decisions = await Decisions.load(
      catalog,
      [],
      mockCredentials.service(),
    );
    expect(spy).toHaveBeenCalledTimes(2);
    expect(decisions.of('component:default/a', 'AES-256')).toEqual([
      {
        entityRef: 'rfc:default/last',
        title: 'last',
        status: undefined,
        date: undefined,
        owner: undefined,
        source: 'record',
      },
    ]);
    // it names no asset for another component, and none for another algorithm
    expect(decisions.of('component:default/b', 'AES-256')).toEqual([]);
    expect(decisions.of('component:default/a', 'RSA')).toEqual([]);
  });
});
