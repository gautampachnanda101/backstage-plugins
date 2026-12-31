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

import { Readable } from 'node:stream';
import { TopologueCollatorFactory } from './collator';

const workspaceFact = (name: string, over: Record<string, unknown> = {}) => ({
  entityRef: `component:default/${name}`,
  state: 'ok',
  workspace: `The ${name}`,
  current: true,
  hasOwner: true,
  ...over,
});
const element = (name: string, path: string, label: string) => ({
  entityRef: `component:default/${name}`,
  workspace: `The ${name}`,
  file: 'svg/container shop.svg',
  path,
  id: 'n0',
  label,
});
const page = (items: unknown[], total: number, offset = 0) => ({
  ok: true,
  status: 200,
  json: async () => ({ items, total, offset, limit: 100 }),
});
const drain = async (r: Readable) => {
  const out: Array<Record<string, unknown>> = [];
  for await (const d of r) out.push(d);
  return out;
};

function factory(
  fetchFn: jest.Mock,
  over: Partial<ConstructorParameters<typeof TopologueCollatorFactory>[0]> = {},
) {
  const warn = jest.fn();
  return {
    warn,
    f: new TopologueCollatorFactory({
      baseUrl: async () => 'http://x/api/topologue',
      token: async () => 'tok',
      logger: { warn },
      fetchFn,
      ...over,
    }),
  };
}

describe('TopologueCollatorFactory', () => {
  it('T-TOPO-SRCH-1 makes one document for each workspace and one for each element, that open the tab', async () => {
    const fetchFn = jest.fn(async (url: string) =>
      url.includes('/facts')
        ? page(
            [
              workspaceFact('shop'),
              workspaceFact('bare', {
                state: 'no-export',
                workspace: undefined,
              }),
            ],
            2,
          )
        : page([element('shop', 'shop.web', 'Web shop')], 1),
    );
    const { f } = factory(fetchFn);
    expect(f.type).toBe('architecture');
    const docs = await drain(await f.getCollator());
    expect(docs).toEqual([
      {
        title: 'The shop',
        text: 'The shop component shop architecture workspace',
        location: '/catalog/default/component/shop/architecture',
        kind: 'workspace',
        entityRef: 'component:default/shop',
        authorization: { resourceRef: 'component:default/shop' },
      },
      {
        title: 'Web shop',
        text: 'Web shop shop.web in The shop',
        location:
          '/catalog/default/component/shop/architecture?view=svg%2Fcontainer%20shop.svg&path=shop.web',
        kind: 'element',
        entityRef: 'component:default/shop',
        authorization: { resourceRef: 'component:default/shop' },
      },
    ]);
    expect(fetchFn).toHaveBeenCalledWith(
      'http://x/api/topologue/facts?offset=0&limit=100',
      { headers: { Authorization: 'Bearer tok' } },
    );
  });

  it('T-TOPO-SRCH-1 reads every page', async () => {
    const fetchFn = jest.fn(async (url: string) => {
      if (url.includes('/elements')) return page([], 0);
      return url.includes('offset=100')
        ? page([workspaceFact('late')], 101, 100)
        : page(
            Array.from({ length: 100 }, (_, i) => workspaceFact(`c${i}`)),
            101,
          );
    });
    const docs = await drain(await factory(fetchFn).f.getCollator());
    expect(docs).toHaveLength(101);
  });

  it('T-TOPO-LINK-4 indexes nothing, and does not fail, when the topologue plugin is absent or answers an error', async () => {
    const absent = factory(jest.fn(), {
      baseUrl: async () => {
        throw new Error('no such plugin');
      },
    });
    expect(await drain(await absent.f.getCollator())).toEqual([]);
    expect(absent.warn).toHaveBeenCalledWith(
      expect.stringContaining('topologue backend'),
    );
    const broken = factory(
      jest.fn().mockResolvedValue({ ok: false, status: 502 }),
    );
    expect(await drain(await broken.f.getCollator())).toEqual([]);
    expect(broken.warn).toHaveBeenCalledWith(expect.stringContaining('502'));
  });
});
