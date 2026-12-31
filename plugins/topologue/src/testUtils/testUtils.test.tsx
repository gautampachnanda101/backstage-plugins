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

import { makeApi, svg } from '.';

describe('makeApi', () => {
  it('answers every call, so that a test names only what it cares about', async () => {
    const api = makeApi();
    const e = { kind: 'component', namespace: 'default', name: 'shop' };
    expect((await api.summary(e)).state).toBe('ok');
    expect((await api.workspaces(0)).items).toHaveLength(3);
    expect(await api.picture(e, 'landscape.svg')).toBe(svg);
    expect((await api.text(e, 'landscape.svg')).elements).toHaveLength(2);
    expect(await api.hasCryptography(e)).toBe(true);
    expect(await api.entitiesByPath('u')).toEqual({
      'shop.orders': 'component:default/orders',
    });
  });
});
