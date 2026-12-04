import { EntityProviderConnection } from '@backstage/plugin-catalog-node';
import { OrgUnit } from '@backstage-community/plugin-decision-records-node';
import {
  ConfigOrgDirectory,
  HttpOrgDirectory,
  MergedOrgDirectory,
} from './directories';
import { OrgEntityProvider } from './OrgEntityProvider';

const units: OrgUnit[] = [
  { id: 'acme', name: 'Acme', type: 'org' },
  { id: 'fintech', name: 'Fintech', parentId: 'acme', type: 'org' },
  { id: 'payments', name: 'Payments', parentId: 'fintech', type: 'sub-org' },
  { id: 'lending', name: 'Lending', parentId: 'fintech', type: 'sub-org' },
];
const conn = () =>
  ({
    applyMutation: jest.fn(async () => {}),
    refresh: jest.fn(),
  } as unknown as EntityProviderConnection & { applyMutation: jest.Mock });
const logger = () => ({ warn: jest.fn(), info: jest.fn(), debug: jest.fn() });

describe('OrgEntityProvider', () => {
  it('T-CAT-ORG-1 has a stable name', () => {
    expect(
      new OrgEntityProvider({
        directory: {
          listOrgUnits: async () => [],
          listOrgRules: async () => [],
        },
        exists: async () => false,
        logger: logger(),
      }).getProviderName(),
    ).toBe('DecisionRecordsOrgEntityProvider');
  });

  it('T-CAT-ORG-2 emits one Group per unit with parent and children, as a full mutation', async () => {
    const c = conn();
    const p = new OrgEntityProvider({
      directory: {
        listOrgUnits: async () => units,
        listOrgRules: async () => [],
      },
      exists: async () => false,
      logger: logger(),
    });
    await p.connect(c);
    await p.refresh();
    const mutation = c.applyMutation.mock.calls[0][0];
    expect(mutation.type).toBe('full');
    const byName = Object.fromEntries(
      mutation.entities.map((e: any) => [e.entity.metadata.name, e]),
    );
    expect(Object.keys(byName).sort()).toEqual([
      'acme',
      'fintech',
      'lending',
      'payments',
    ]);
    expect(byName.fintech.entity).toMatchObject({
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'Group',
      metadata: {
        name: 'fintech',
        title: 'Fintech',
        annotations: {
          'decisions.backstage.io/managed-by': 'decision-records',
          'backstage.io/managed-by-location': 'decision-records:orgs/fintech',
          'backstage.io/managed-by-origin-location':
            'decision-records:orgs/fintech',
        },
      },
      spec: {
        type: 'org',
        profile: { displayName: 'Fintech' },
        parent: 'acme',
        children: ['lending', 'payments'],
      },
    });
    expect(byName.acme.entity.spec.parent).toBeUndefined();
    expect(byName.payments.entity.spec.children).toEqual([]);
    expect(byName.payments.locationKey).toBe('decision-records:orgs');
  });

  it('T-CAT-ORG-3 skips units defined in YAML elsewhere and reports them', async () => {
    const c = conn();
    const onShadowed = jest.fn();
    const p = new OrgEntityProvider({
      directory: {
        listOrgUnits: async () => units,
        listOrgRules: async () => [],
      },
      exists: async ref => ref === 'group:default/fintech',
      logger: logger(),
      onShadowed,
    });
    await p.connect(c);
    await p.refresh();
    const names = c.applyMutation.mock.calls[0][0].entities.map(
      (e: any) => e.entity.metadata.name,
    );
    expect(names).not.toContain('fintech');
    expect(onShadowed).toHaveBeenCalledWith('fintech');
    expect(names).toHaveLength(3);
  });

  it('T-CAT-ORG-3 units flagged as shadowed by the directory are skipped too', async () => {
    const c = conn();
    const p = new OrgEntityProvider({
      directory: {
        listOrgUnits: async () => [{ ...units[0], shadowed: true }, units[1]],
        listOrgRules: async () => [],
      },
      exists: async () => false,
      logger: logger(),
    });
    await p.connect(c);
    await p.refresh();
    expect(
      c.applyMutation.mock.calls[0][0].entities.map(
        (e: any) => e.entity.metadata.name,
      ),
    ).toEqual(['fintech']);
  });

  it('T-CAT-ORG-4 refresh before connect is a no-op, and a failing directory keeps the previous state', async () => {
    const log = logger();
    let fail = false;
    const p = new OrgEntityProvider({
      directory: {
        listOrgUnits: async () => {
          if (fail) throw new Error('backend down');
          return units;
        },
        listOrgRules: async () => [],
      },
      exists: async () => false,
      logger: log,
    });
    await p.refresh();
    const c = conn();
    await p.connect(c);
    await p.refresh();
    expect(c.applyMutation).toHaveBeenCalledTimes(1);
    fail = true;
    await p.refresh();
    expect(c.applyMutation).toHaveBeenCalledTimes(1);
    expect(log.warn).toHaveBeenCalledWith(
      expect.stringContaining('backend down'),
    );
  });
});

describe('org directories', () => {
  it('T-CAT-ORG-1 ConfigOrgDirectory reads rules from config entries and has no units', async () => {
    const d = new ConfigOrgDirectory({
      orgRules: [
        { unit: 'payments', kind: 'central-path', value: 'x', priority: 5 },
        { unit: 'fintech', kind: 'github-topic', value: 't' },
      ],
    });
    expect(await d.listOrgUnits()).toEqual([]);
    expect(await d.listOrgRules()).toEqual([
      {
        id: 'config-0',
        unitId: 'payments',
        kind: 'central-path',
        value: 'x',
        priority: 5,
      },
      {
        id: 'config-1',
        unitId: 'fintech',
        kind: 'github-topic',
        value: 't',
        priority: 100,
      },
    ]);
  });

  it('T-CAT-ORG-1 HttpOrgDirectory calls the backend with a service token and parses the response', async () => {
    const fetchFn = jest.fn(async (url: string) => ({
      ok: true,
      json: async () =>
        url.endsWith('/internal/units')
          ? { items: [{ id: 'a', name: 'A', type: 'org' }] }
          : {
              items: [
                {
                  id: 'r',
                  unitId: 'a',
                  kind: 'central-path',
                  value: 'v',
                  priority: 1,
                },
              ],
            },
    }));
    const d = new HttpOrgDirectory({
      baseUrl: async () => 'http://backend/api/org-units',
      paths: { units: '/internal/units', rules: '/internal/org-rules' },
      token: async () => 'tok',
      fetch: fetchFn as any,
    });
    expect(await d.listOrgUnits()).toEqual([
      { id: 'a', name: 'A', type: 'org' },
    ]);
    expect(await d.listOrgRules()).toHaveLength(1);
    expect(fetchFn).toHaveBeenCalledWith(
      'http://backend/api/org-units/internal/units',
      { headers: { Authorization: 'Bearer tok' } },
    );
  });

  it('T-CAT-ORG-1 HttpOrgDirectory throws on a non-OK response and on a malformed body', async () => {
    const mk = (res: any) =>
      new HttpOrgDirectory({
        baseUrl: async () => 'http://b',
        paths: { units: '/u', rules: '/r' },
        token: async () => 't',
        fetch: (async () => res) as any,
      });
    await expect(mk({ ok: false, status: 503 }).listOrgUnits()).rejects.toThrow(
      /503/,
    );
    await expect(
      mk({ ok: true, json: async () => ({ nope: 1 }) }).listOrgUnits(),
    ).rejects.toThrow(/malformed/);
  });

  it('T-CAT-ORG-1 HttpOrgDirectory without a path for a kind returns nothing for it', async () => {
    const d = new HttpOrgDirectory({
      baseUrl: async () => 'http://b',
      paths: {},
      token: async () => 't',
      fetch: (async () => {
        throw new Error('must not be called');
      }) as any,
    });
    expect(await d.listOrgUnits()).toEqual([]);
    expect(await d.listOrgRules()).toEqual([]);
  });

  it('T-CAT-ORG-1 MergedOrgDirectory combines sources; later sources win by id; a failing source is skipped', async () => {
    const a = {
      listOrgUnits: async () => [
        { id: 'x', name: 'From A', type: 'org' as const },
      ],
      listOrgRules: async () => [
        {
          id: 'ra',
          unitId: 'x',
          kind: 'central-path' as const,
          value: 'a',
          priority: 1,
        },
      ],
    };
    const b = {
      listOrgUnits: async () => [
        { id: 'x', name: 'From B', type: 'org' as const },
        { id: 'y', name: 'Y', type: 'team' as const },
      ],
      listOrgRules: async () => [],
    };
    const broken = {
      listOrgUnits: async (): Promise<OrgUnit[]> => {
        throw new Error('down');
      },
      listOrgRules: async () => {
        throw new Error('down');
      },
    };
    const log = { warn: jest.fn() };
    const m = new MergedOrgDirectory([a, broken, b], log);
    expect((await m.listOrgUnits()).map(u => `${u.id}:${u.name}`)).toEqual([
      'x:From B',
      'y:Y',
    ]);
    expect(await m.listOrgRules()).toHaveLength(1);
    expect(log.warn).toHaveBeenCalledTimes(2);
  });
});
