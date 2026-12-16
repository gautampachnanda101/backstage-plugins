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

import { CbomClient } from './CbomClient';

describe('CbomClient', () => {
  const calls: string[] = [];
  const client = (ok = true) =>
    new CbomClient({
      discoveryApi: { getBaseUrl: async () => 'http://x/api/cbom' },
      fetchApi: {
        fetch: (async (url: string) => {
          calls.push(url);
          return new Response(JSON.stringify(ok ? { items: [1] } : {}), {
            status: ok ? 200 : 404,
            headers: { 'Content-Type': 'application/json' },
          });
        }) as typeof fetch,
      },
    });
  const ref = { namespace: 'default', name: 'a b' };

  it('asks the backend for a component, its assets and one asset', async () => {
    expect(await client().statuses()).toEqual([1]);
    await client().summary(ref);
    await client().assets(ref, { status: 'deprecated', q: '', offset: 0 });
    await client().asset(ref, 'x/y');
    expect(calls).toEqual([
      'http://x/api/cbom/statuses',
      'http://x/api/cbom/components/default/a%20b',
      'http://x/api/cbom/components/default/a%20b/assets?status=deprecated&offset=0',
      'http://x/api/cbom/components/default/a%20b/assets/x%2Fy',
    ]);
  });

  it('raises what the backend answers with', async () => {
    await expect(client(false).summary(ref)).rejects.toThrow('404');
  });
});
