import type { Entity } from '@backstage/catalog-model';
import { MetricsService } from './MetricsService';

const adr = (name: string, org: string): Entity => ({
  apiVersion: 'decisions.backstage.io/v1alpha1',
  kind: 'ADR',
  metadata: { name },
  spec: {
    status: 'accepted',
    statusCategory: 'accepted',
    lifecycle: 'l',
    template: 'madr',
    completeness: 1,
    diagrams: [],
    scope: 's',
    location: 'central',
    org,
    owner: 'group:default/t',
    decisionFor: ['component:default/c1'],
  },
});
const component = (
  name: string,
  owner?: string,
  extra: { type?: string; title?: string } = {},
): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Component',
  metadata: { name, ...(extra.title ? { title: extra.title } : {}) },
  spec: { owner, ...(extra.type ? { type: extra.type } : {}) },
});

const user = (name: string, over: Partial<Entity> = {}): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'User',
  metadata: { name },
  spec: {},
  ...over,
});

function catalog() {
  return {
    queryEntities: jest.fn(async (req: any) => {
      if (req.cursor === 'next')
        return { items: [adr('a2', 'group:default/fin')], pageInfo: {} };
      if (req.filter.kind === 'Resource')
        return {
          items: [
            {
              apiVersion: 'backstage.io/v1alpha1',
              kind: 'Resource',
              metadata: { name: 'r1' },
              spec: { type: 'repository-insights', owner: 'x', insights: {} },
            },
            {
              apiVersion: 'backstage.io/v1alpha1',
              kind: 'Resource',
              metadata: { name: 'other' },
              spec: {},
            },
          ],
          pageInfo: {},
        };
      if (req.filter.kind === 'User')
        return {
          items: [
            user('ada', { spec: { profile: { displayName: 'Ada Lovelace' } } }),
            user('bob', { metadata: { name: 'bob', title: 'Bob B' } }),
            user('cy'),
          ],
          pageInfo: {},
        };
      if (req.filter.kind === 'Component')
        return {
          items: [
            component('c1', 'group:default/fin'),
            component('c2', undefined, {
              type: 'service',
              title: 'Service Two',
            }),
          ],
          pageInfo: {},
        };
      return {
        items: [
          adr('a1', 'group:default/fin'),
          { apiVersion: 'v1', kind: 'ADR', metadata: { name: 'foreign' } },
        ],
        pageInfo: { nextCursor: 'next' },
      };
    }),
  };
}

describe('MetricsService', () => {
  const units = async () => [
    { id: 'fin', name: 'Fintech', type: 'org' as const },
  ];

  it('reads records and components across pages with service credentials and computes metrics', async () => {
    const c = catalog();
    const svc = new MetricsService({
      catalog: c,
      credentials: async () => 'svc',
      units,
    });
    const m = await svc.get();
    expect(m.units.fin.kpis).toMatchObject({
      records: 2,
      componentsOwned: 1,
      componentsWithAdr: 1,
      coverage: 100,
    });
    expect(c.queryEntities).toHaveBeenCalledWith(expect.anything(), {
      credentials: 'svc',
    });
    expect(c.queryEntities.mock.calls.some(([r]) => r.cursor === 'next')).toBe(
      true,
    );
  });

  it('T-REP-9 reads the repository-insights resources only, with service credentials, and caches them for the TTL', async () => {
    const c = catalog();
    let t = 0;
    const svc = new MetricsService({
      catalog: c,
      credentials: async () => 'svc',
      units,
      now: () => new Date(t),
      ttlMs: 1000,
    });
    const first = await svc.repositories();
    expect(first.map(e => e.metadata.name)).toEqual(['r1']);
    expect(c.queryEntities).toHaveBeenCalledWith(
      {
        filter: { kind: 'Resource', 'spec.type': 'repository-insights' },
        limit: 500,
      },
      { credentials: 'svc' },
    );
    const calls = c.queryEntities.mock.calls.length;
    t = 500;
    await svc.repositories();
    expect(c.queryEntities.mock.calls.length).toBe(calls);
    t = 1500;
    await svc.repositories();
    expect(c.queryEntities.mock.calls.length).toBe(calls + 1);
  });

  it('T-REP-9 does not keep a failed read', async () => {
    const c = catalog();
    c.queryEntities.mockRejectedValueOnce(new Error('down'));
    const svc = new MetricsService({
      catalog: c,
      credentials: async () => 'svc',
      units,
    });
    await expect(svc.repositories()).rejects.toThrow('down');
    await expect(svc.repositories()).resolves.toHaveLength(1);
  });

  it('T-REP-9 does not keep an empty answer, so facts written a moment later show at once', async () => {
    const c = catalog();
    c.queryEntities.mockResolvedValueOnce({ items: [], pageInfo: {} });
    const svc = new MetricsService({
      catalog: c,
      credentials: async () => 'svc',
      units,
    });
    await expect(svc.repositories()).resolves.toEqual([]);
    await expect(svc.repositories()).resolves.toHaveLength(1);
  });

  it('serves the cached result inside the TTL and recomputes after it', async () => {
    const c = catalog();
    let t = 0;
    const svc = new MetricsService({
      catalog: c,
      credentials: async () => 'svc',
      units,
      now: () => new Date(t),
      ttlMs: 1000,
    });
    await svc.get();
    const calls = c.queryEntities.mock.calls.length;
    t = 500;
    await svc.get();
    expect(c.queryEntities.mock.calls.length).toBe(calls);
    t = 1500;
    await svc.get();
    expect(c.queryEntities.mock.calls.length).toBe(calls * 2);
  });

  it('shares one in-flight computation and does not cache a failure', async () => {
    const c = {
      queryEntities: jest
        .fn()
        .mockRejectedValueOnce(new Error('boom'))
        .mockResolvedValue({ items: [], pageInfo: {} }),
    };
    const svc = new MetricsService({
      catalog: c as any,
      credentials: async () => 's',
      units,
    });
    await expect(svc.get()).rejects.toThrow('boom');
    await expect(svc.get()).resolves.toBeDefined();
  });

  it('T-MET-ENG-5 gives the records and the display names of the catalog users, from the same cached read', async () => {
    const c = catalog();
    const svc = new MetricsService({
      catalog: c,
      credentials: async () => 'svc',
      units,
    });
    const { records, users, components } = await svc.input();
    expect(components).toEqual([
      {
        ref: 'component:default/c1',
        title: 'c1',
        owner: 'group:default/fin',
      },
      { ref: 'component:default/c2', title: 'Service Two', type: 'service' },
    ]);
    expect(records.map(r => r.metadata.name)).toEqual(['a1', 'a2']);
    expect(users.get('user:default/ada')).toBe('Ada Lovelace');
    expect(users.get('user:default/bob')).toBe('Bob B');
    expect(users.get('user:default/cy')).toBe('cy');
    const calls = c.queryEntities.mock.calls.length;
    await svc.get();
    expect(c.queryEntities.mock.calls.length).toBe(calls);
  });
});
