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

import type { Entity } from '@backstage/catalog-model';
import { elementsOf, factsOf, MAX_ELEMENTS } from './insights';

const entity = (name: string, owner?: string): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Component',
  metadata: { name, namespace: 'default' },
  spec: owner ? { owner } : {},
});
const summary = (name: string, over: Record<string, unknown> = {}) => ({
  entityRef: `component:default/${name}`,
  state: 'ok',
  source: 'current',
  workspace: { id: name, title: `The ${name}` },
  files: [
    { format: 'markdown', path: 'a.md' },
    { format: 'svg', path: 'container.svg' },
    { format: 'svg', path: 'context.svg' },
  ],
  ...over,
});
const named = (s: ReturnType<typeof summary>) => s.entityRef.split('/')[1];

describe('factsOf', () => {
  it('T-TOPO-INS-1 says whether an entity has an export, whether it is current and whether it has an owner', async () => {
    const all: Record<string, ReturnType<typeof summary>> = {
      a: summary('a'),
      b: summary('b', { source: 'out-of-date' }),
      c: summary('c', { source: 'unknown' }),
      d: summary('d', { state: 'no-export', source: undefined }),
    };
    const service = { summary: async (e: Entity) => all[e.metadata.name] };
    const facts = await factsOf(service as never, [
      entity('a', 'group:default/team-a'),
      entity('b'),
      entity('c'),
      entity('d'),
    ]);
    expect(facts).toEqual([
      {
        entityRef: 'component:default/a',
        state: 'ok',
        workspace: 'The a',
        source: 'current',
        current: true,
        hasOwner: true,
      },
      {
        entityRef: 'component:default/b',
        state: 'ok',
        workspace: 'The b',
        source: 'out-of-date',
        current: false,
        hasOwner: false,
      },
      {
        entityRef: 'component:default/c',
        state: 'ok',
        workspace: 'The c',
        source: 'unknown',
        current: false,
        hasOwner: false,
      },
      {
        entityRef: 'component:default/d',
        state: 'no-export',
        workspace: 'The d',
        current: false,
        hasOwner: false,
      },
    ]);
  });

  it('T-TOPO-INS-1 does not fail the page for one entity that cannot be read', async () => {
    const service = {
      summary: async (e: Entity) => {
        if (e.metadata.name === 'bad') throw new Error('boom');
        return summary(e.metadata.name);
      },
    };
    const facts = await factsOf(service as never, [
      entity('bad'),
      entity('good'),
    ]);
    expect(facts).toEqual([
      {
        entityRef: 'component:default/bad',
        state: 'error',
        current: false,
        hasOwner: false,
      },
      expect.objectContaining({ entityRef: 'component:default/good' }),
    ]);
  });
});

describe('factsOf load', () => {
  it('T-TOPO-API-1 reads at most a few entities at once, and keeps their order', async () => {
    let running = 0;
    let most = 0;
    const service = {
      summary: async (e: Entity) => {
        running++;
        most = Math.max(most, running);
        await new Promise(r => setTimeout(r, 5));
        running--;
        return summary(e.metadata.name);
      },
    };
    const names = Array.from({ length: 23 }, (_, i) => `c${i}`);
    const facts = await factsOf(
      service as never,
      names.map(n => entity(n)),
    );
    expect(most).toBeLessThanOrEqual(5);
    expect(facts.map(f => f.entityRef)).toEqual(
      names.map(n => `component:default/${n}`),
    );
  });

  it('T-TOPO-INS-1 says which entity could not be read, and not why', async () => {
    const warn = jest.fn();
    const service = {
      summary: async () => {
        throw new Error('secret detail');
      },
    };
    await factsOf(service as never, [entity('bad')], { warn });
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('component:default/bad'),
    );
    expect(warn.mock.calls[0][0]).not.toContain('secret');
  });
});

describe('elementsOf', () => {
  const picture = (n: number) => ({
    ok: true,
    text: {
      title: '',
      description: '',
      connections: [],
      elements: Array.from({ length: n }, (_, i) => ({
        id: `n${i}`,
        path: `shop.e${i}`,
        label: `Element ${i}`,
      })),
    },
  });
  /** the summaries of a page, which read no source file */
  const summariesOf =
    (make: (e: Entity) => ReturnType<typeof summary> | Promise<never>) =>
    async (es: Entity[]) =>
      Promise.all(es.map(async e => make(e)));

  it('T-TOPO-API-1 lists the elements of the first picture of each workspace, and none for one with no export, reading no source file', async () => {
    const text = jest.fn(async () => picture(2) as never);
    const summaries = jest.fn(
      summariesOf(e =>
        e.metadata.name === 'none'
          ? summary('none', { state: 'no-export' })
          : summary(e.metadata.name),
      ),
    );
    const found = await elementsOf({ summaries, text } as never, [
      entity('shop'),
      entity('none'),
    ]);
    expect(summaries).toHaveBeenCalledTimes(1);
    expect(text).toHaveBeenCalledTimes(1);
    expect(text).toHaveBeenCalledWith(expect.anything(), 'container.svg');
    expect(found).toEqual([
      {
        entityRef: 'component:default/shop',
        workspace: 'The shop',
        file: 'container.svg',
        path: 'shop.e0',
        id: 'n0',
        label: 'Element 0',
      },
      {
        entityRef: 'component:default/shop',
        workspace: 'The shop',
        file: 'container.svg',
        path: 'shop.e1',
        id: 'n1',
        label: 'Element 1',
      },
    ]);
  });

  it('T-TOPO-API-1 keeps at most 500 elements of one workspace', async () => {
    const service = {
      summaries: summariesOf(() => summary('big')),
      text: async () => picture(MAX_ELEMENTS + 20) as never,
    };
    expect(await elementsOf(service as never, [entity('big')])).toHaveLength(
      MAX_ELEMENTS,
    );
  });

  it('T-TOPO-API-1 skips a workspace with no picture and one that is refused, and says why a workspace that fails was skipped', async () => {
    const warn = jest.fn();
    const service = {
      summaries: summariesOf(e =>
        e.metadata.name === 'text-only'
          ? summary('text-only', {
              files: [{ format: 'markdown', path: 'a.md' }],
            })
          : summary(e.metadata.name),
      ),
      text: async (e: Entity) => {
        if (e.metadata.name === 'throws') throw new Error('boom');
        return { ok: false, reason: 'integrity' } as never;
      },
    };
    expect(
      await elementsOf(
        service as never,
        [entity('text-only'), entity('throws'), entity('refused')],
        { warn },
      ),
    ).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('component:default/throws'),
    );
    expect(warn.mock.calls[0][0]).not.toContain('boom');
  });

  it('T-TOPO-API-1 gives an empty workspace title when the summary has none', async () => {
    const service = {
      summaries: summariesOf(() => summary('shop', { workspace: undefined })),
      text: async () => picture(1) as never,
    };
    const [one] = await elementsOf(service as never, [entity('shop')]);
    expect(one.workspace).toBe('');
  });

  it('T-TOPO-API-1 leaves out the id of an element that has none', async () => {
    const service = {
      summaries: summariesOf(() => summary('shop')),
      text: async () =>
        ({
          ok: true,
          text: {
            title: '',
            description: '',
            connections: [],
            elements: [{ path: 'shop.x', label: 'X' }],
          },
        } as never),
    };
    const [one] = await elementsOf(service as never, [entity('shop')]);
    expect(one).not.toHaveProperty('id');
  });
});
