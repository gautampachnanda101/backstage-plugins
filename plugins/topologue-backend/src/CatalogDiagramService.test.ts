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

import type { BackstageCredentials } from '@backstage/backend-plugin-api';
import type { Entity } from '@backstage/catalog-model';
import {
  CatalogDiagramService,
  type DiagramLibrary,
} from './CatalogDiagramService';

const credentials = {} as BackstageCredentials;

const entity = (
  kind: string,
  name: string,
  more: {
    spec?: Record<string, unknown>;
    relations?: { type: string; targetRef: string }[];
    title?: string;
  } = {},
): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind,
  metadata: { name, namespace: 'default', title: more.title },
  spec: more.spec as Entity['spec'],
  relations: more.relations,
});

const payments = entity('System', 'payments', {
  spec: { domain: 'commerce' },
  relations: [{ type: 'partOf', targetRef: 'domain:default/commerce' }],
});
const api = entity('Component', 'payments-api', {
  spec: { type: 'service', system: 'payments' },
  relations: [
    { type: 'partOf', targetRef: 'system:default/payments' },
    { type: 'dependsOn', targetRef: 'component:default/auth' },
    { type: 'dependsOn', targetRef: 'component:default/gone' },
  ],
});
const db = entity('Resource', 'payments-db', {
  spec: { type: 'database', system: 'payments' },
  relations: [{ type: 'partOf', targetRef: 'system:default/payments' }],
});
const elsewhere = entity('Component', 'other', {
  spec: { system: 'payments' },
  relations: [{ type: 'partOf', targetRef: 'system:other/payments' }],
});
const auth = entity('Component', 'auth', { spec: { type: 'service' } });
const adr = entity('ADR', 'adr-1', {
  relations: [
    { type: 'decisionFor', targetRef: 'component:default/payments-api' },
  ],
});
const adrOther = entity('ADR', 'adr-2', {
  relations: [
    { type: 'decisionFor', targetRef: 'component:default/unrelated' },
  ],
});
const adrBare = entity('ADR', 'adr-3');
const commerce = entity('Domain', 'commerce');

const svg =
  '<svg xmlns="http://www.w3.org/2000/svg"><script>x</script><rect/></svg>';

/** A catalog that answers by the filter it is asked, a page at a time. */
function catalogOf(all: Entity[]) {
  return {
    queryEntities: jest.fn(async (request: any, _options?: unknown) => {
      const filter = request.filter ?? {};
      const kinds = [filter.kind].flat().map((k: string) => k.toLowerCase());
      const matches = all.filter(e => {
        if (!kinds.includes(e.kind.toLowerCase())) return false;
        const key = Object.keys(filter).find(k => k.startsWith('spec.'));
        if (!key) return true;
        const want = [filter[key]].flat();
        return want.includes((e.spec as any)?.[key.slice(5)]);
      });
      const offset = request.offset ?? 0;
      return {
        items: matches.slice(offset, offset + request.limit),
        totalItems: matches.length,
      };
    }),
    getEntitiesByRefs: jest.fn(
      async ({ entityRefs }: { entityRefs: string[] }) => ({
        items: entityRefs.map(ref =>
          all.find(
            e => `${e.kind}:default/${e.metadata.name}`.toLowerCase() === ref,
          ),
        ),
      }),
    ),
  };
}

const library = (over: Partial<ReturnType<DiagramLibrary['render']>> = {}) => ({
  render: jest.fn(() => ({
    ok: true,
    problems: [
      "/workspace/workspace.topo warning [missing-owner] system 'x' has no owner",
      '/workspace/workspace.topo warning [missing-decision-file] decision "adr:1"',
      '/workspace/workspace.topo warning [unknown-thing] something real',
    ],
    pictures: { 'payments-containers.svg': svg, 'compliance.svg': '<svg/>' },
    ...over,
  })),
});

function service(
  all: Entity[],
  lib: DiagramLibrary | null | Error = library(),
  maxEntities = 300,
) {
  const catalog = catalogOf(all);
  return {
    catalog,
    service: new CatalogDiagramService({
      catalog: catalog as any,
      loadLibrary: async () => {
        if (lib instanceof Error) throw lib;
        return lib ?? undefined;
      },
      maxEntities,
    }),
  };
}

describe('CatalogDiagramService', () => {
  const all = [
    payments,
    api,
    db,
    elsewhere,
    auth,
    adr,
    adrOther,
    adrBare,
    commerce,
  ];

  it('answers nothing for a kind that has no diagram', async () => {
    const { service: s } = service(all);
    expect(await s.diagram(api, credentials)).toBeUndefined();
  });

  it('draws a System from its members, neighbours and decisions (TOPO-CAT-2, -4)', async () => {
    const lib = library();
    const { service: s, catalog } = service(all, lib);
    const result = await s.diagram(payments, credentials);
    expect(result).toMatchObject({
      renderer: 'available',
      leftOut: 0,
      problems: [
        '/workspace/workspace.topo warning [unknown-thing] something real',
      ],
    });
    expect(result!.text).toContain(
      'container component-payments-api "payments-api"',
    );
    expect(result!.text).toContain('datastore resource-payments-db');
    expect(result!.text).not.toContain('component-other');
    expect(result!.text).toContain('external component-auth');
    expect(result!.text).not.toContain('component-gone');
    expect(result!.text).toContain('decision "adr:default/adr-1"');
    expect(result!.text).not.toContain('adr-2');
    expect(result!.svg).not.toContain('script');
    expect(result!.svg).toContain('<rect');
    expect(lib.render).toHaveBeenCalledWith(result!.text, {
      view: 'payments-containers',
    });
    expect(catalog.queryEntities.mock.calls[0][1]).toEqual({ credentials });
  });

  it('draws a Domain from its Systems (TOPO-CAT-3)', async () => {
    const lib = library({
      pictures: { 'commerce-landscape.svg': svg },
    });
    const { service: s } = service(all, lib);
    const result = await s.diagram(commerce, credentials);
    expect(result!.text).toContain('system system-payments');
    expect(result!.text).toContain('view commerce-landscape');
    expect(result!.renderer).toBe('available');
    expect(result!.svg).toContain('<rect');
  });

  it('draws a Domain with no Systems', async () => {
    const { service: s } = service([commerce], library({ pictures: {} }));
    const result = await s.diagram(commerce, credentials);
    expect(result!.text).toContain('workspace catalog-commerce');
    expect(result!.svg).toBeUndefined();
  });

  it('says how many entities it left out (TOPO-CAT-5)', async () => {
    const many = Array.from({ length: 7 }, (_, i) =>
      entity('Component', `c${i}`, {
        spec: { system: 'payments' },
        relations: [{ type: 'partOf', targetRef: 'system:default/payments' }],
      }),
    );
    const { service: s } = service([payments, ...many], library(), 3);
    const result = await s.diagram(payments, credentials);
    expect(result!.leftOut).toBe(4);
    expect(result!.text.match(/container component-c/g)).toHaveLength(3);
  });

  it('draws no picture from a file that is not one', async () => {
    const lib = library({ pictures: { 'payments-containers.svg': 'nope' } });
    const result = await service(all, lib).service.diagram(
      payments,
      credentials,
    );
    expect(result!.renderer).toBe('available');
    expect(result!.svg).toBeUndefined();
  });

  it('reads in pages', async () => {
    const many = Array.from({ length: 620 }, (_, i) =>
      entity('Component', `c${i}`, {
        spec: { system: 'payments' },
        relations: [{ type: 'partOf', targetRef: 'system:default/payments' }],
      }),
    );
    const { service: s, catalog } = service(
      [payments, ...many],
      library(),
      10_000,
    );
    const result = await s.diagram(payments, credentials);
    expect(result!.leftOut).toBe(0);
    expect(catalog.queryEntities.mock.calls.every(c => c[0].limit <= 500)).toBe(
      true,
    );
    expect(catalog.queryEntities.mock.calls.length).toBeGreaterThan(2);
  });

  it('gives the text and the reason when the library is not installed (TOPO-CAT-6)', async () => {
    const { service: s } = service(all, null);
    const result = await s.diagram(payments, credentials);
    expect(result).toMatchObject({
      renderer: 'unavailable',
      reason: 'not-installed',
      problems: [],
    });
    expect(result!.text).toContain('system system-payments');
    expect(result!.svg).toBeUndefined();
  });

  it('gives the text and the reason when the library fails to load', async () => {
    const { service: s } = service(all, new Error('boom'));
    const result = await s.diagram(payments, credentials);
    expect(result).toMatchObject({ renderer: 'unavailable', reason: 'failed' });
  });

  it('gives the text and the reason when the library throws or refuses the text', async () => {
    const throws = {
      render: jest.fn(() => {
        throw new Error('x');
      }),
    };
    expect(
      (await service(all, throws).service.diagram(payments, credentials))!
        .reason,
    ).toBe('failed');
    const refuses = library({ ok: false, problems: ['bad'], pictures: {} });
    const result = await service(all, refuses).service.diagram(
      payments,
      credentials,
    );
    expect(result).toMatchObject({
      renderer: 'unavailable',
      reason: 'rejected',
      problems: ['bad'],
    });
  });

  it('draws a text again from its cache, and forgets the oldest past 100 (TOPO-CAT-8)', async () => {
    const lib = library();
    const { service: s } = service(all, lib);
    await s.diagram(payments, credentials);
    await s.diagram(payments, credentials);
    expect(lib.render).toHaveBeenCalledTimes(1);

    for (let i = 0; i < 100; i++) {
      await s.diagram(entity('System', `s${i}`), credentials);
    }
    await s.diagram(payments, credentials);
    expect(lib.render).toHaveBeenCalledTimes(102);
  });

  it('loads the library once', async () => {
    const load = jest.fn(async () => library());
    const catalog = catalogOf(all);
    const s = new CatalogDiagramService({
      catalog: catalog as any,
      loadLibrary: load,
      maxEntities: 300,
    });
    await s.diagram(payments, credentials);
    await s.diagram(commerce, credentials);
    expect(load).toHaveBeenCalledTimes(1);
  });
});
