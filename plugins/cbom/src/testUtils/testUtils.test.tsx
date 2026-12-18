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

import { makeApi } from '.';

describe('makeApi', () => {
  it('answers every call, so that a test names only what it cares about', async () => {
    const api = makeApi();
    const c = { namespace: 'default', name: 'a' };
    expect(await api.statuses()).not.toHaveLength(0);
    expect((await api.summary(c)).state).toBe('ok');
    expect((await api.assets(c, {})).total).toBe(30);
    expect((await api.asset(c, '2')).alsoUsedBy).toEqual([]);
    expect(await api.file(c)).toBeInstanceOf(Blob);
    expect((await api.portfolio()).owners).toHaveLength(2);
    expect((await api.ownerComponents('x', 0)).total).toBe(1);
    expect((await api.algorithms(0)).total).toBe(1);
    expect((await api.certificates(0)).total).toBe(2);
    expect(await api.canPropose('component:default/a')).toEqual({
      canPropose: true,
    });
    expect(await api.propose({} as never)).toContain('pull');
  });
});
