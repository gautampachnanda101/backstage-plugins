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
  const calls: Array<[string, RequestInit | undefined]> = [];
  const client = (
    status = 200,
    githubAuthApi?: ConstructorParameters<
      typeof CbomClient
    >[0]['githubAuthApi'],
  ) =>
    new CbomClient({
      githubAuthApi,
      discoveryApi: { getBaseUrl: async id => `http://x/api/${id}` },
      fetchApi: {
        fetch: (async (url: string, init?: RequestInit) => {
          calls.push([url, init]);
          return new Response(
            JSON.stringify({
              items: [{ id: 'madr' }],
              prs: [{ url: 'http://git/pull/1' }],
            }),
            { status, headers: { 'Content-Type': 'application/json' } },
          );
        }) as typeof fetch,
      },
    });
  const ref = { namespace: 'default', name: 'a b' };

  it('asks the cbom backend for everything it shows', async () => {
    expect(await client().statuses()).toEqual([{ id: 'madr' }]);
    await client().summary(ref);
    await client().assets(ref, { status: 'deprecated', q: '', offset: 0 });
    await client().asset(ref, 'x/y');
    await client().file(ref);
    await client().portfolio();
    await client().ownerComponents('group:default/p', 25);
    await client().algorithms(0);
    await client().certificates(0);
    const base = 'http://x/api/cbom';
    const component = `${base}/components/default/a%20b`;
    expect(calls.map(c => c[0])).toEqual([
      `${base}/statuses`,
      component,
      `${component}/assets?status=deprecated&offset=0`,
      `${component}/assets/x%2Fy`,
      `${component}/file`,
      `${base}/portfolio`,
      `${base}/portfolio/components?owner=group%3Adefault%2Fp&offset=25&limit=25`,
      `${base}/algorithms?offset=0&limit=25`,
      `${base}/certificates?offset=0&limit=25`,
    ]);
  });

  it('T-CBOM-UI-11 asks decision records whether this reader can propose for a component', async () => {
    calls.length = 0;
    await client().canPropose('component:default/a b');
    expect(calls[0][0]).toBe(
      'http://x/api/decision-records/authoring/capability?componentRef=component%3Adefault%2Fa+b',
    );
  });

  it("T-CBOM-UI-11 sends the user's own GitHub token to decision records only, asked for without a prompt", async () => {
    calls.length = 0;
    const asked: unknown[][] = [];
    const c = client(200, {
      getAccessToken: async (...a: unknown[]) => {
        asked.push(a);
        return 'ghu_user_token_12345';
      },
    });
    await c.canPropose('component:default/a');
    await c.summary({ namespace: 'default', name: 'a' });
    expect(new Headers(calls[0][1]?.headers).get('X-GitHub-Token')).toBe(
      'ghu_user_token_12345',
    );
    expect(calls[1][1]?.headers).toBeUndefined();
    expect(asked[0]).toEqual(['repo', { optional: true }]);
    calls.length = 0;
    await c.propose({
      componentRef: 'component:default/a',
      asset: 'RSA',
      title: 'Replace it',
      context: 'c',
      options: 'o',
      outcome: 'b',
    });
    expect(
      calls.map(x => new Headers(x[1]?.headers).get('X-GitHub-Token')),
    ).toEqual([null, 'ghu_user_token_12345']);
  });

  it('T-CBOM-UI-11 sends no token when the user is not signed in to GitHub or it cannot be had', async () => {
    for (const getAccessToken of [
      async () => '',
      async () => {
        throw new Error('no GitHub sign-in');
      },
    ]) {
      calls.length = 0;
      await client(200, { getAccessToken }).canPropose('component:default/a');
      expect(new Headers(calls[0][1]?.headers).has('X-GitHub-Token')).toBe(
        false,
      );
    }
  });

  it('proposes an ADR through decision records and gives the pull request', async () => {
    calls.length = 0;
    const url = await client().propose({
      componentRef: 'component:default/a',
      asset: 'RSA, [old]',
      title: 'Replace it',
      context: 'Because.',
      options: '* a',
      outcome: 'b',
    });
    expect(url).toBe('http://git/pull/1');
    expect(calls[0][0]).toBe(
      'http://x/api/decision-records/templates?kind=ADR',
    );
    expect(calls[1][0]).toBe('http://x/api/decision-records/records/pr');
    expect(JSON.parse(calls[1][1]!.body as string)).toEqual({
      kind: 'ADR',
      templateId: 'madr',
      target: 'component',
      componentRef: 'component:default/a',
      title: 'Replace it',
      decisionFor: ['component:default/a'],
      crypto: ['RSA   old '],
      sections: {
        'Context and Problem Statement': 'Because.',
        'Considered Options': '* a',
        'Decision Outcome': 'b',
      },
    });
  });

  it('raises what the backend answers with', async () => {
    await expect(client(404).summary(ref)).rejects.toThrow('404');
  });
});
