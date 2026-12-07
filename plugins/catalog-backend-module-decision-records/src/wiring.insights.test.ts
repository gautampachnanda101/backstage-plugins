import { ConfigReader } from '@backstage/config';
import { createDecisionRecordsCatalog, WiringDeps } from './wiring';

const snapshot = {
  headSha: 'h1',
  defaultBranch: 'main',
  pulls: [],
  workflowRuns: [],
  checkRuns: [],
  branches: [],
  commits: [],
  releases: [],
  fileSizes: {},
};

const wire = (
  insights: {
    enabled?: boolean;
    quality?: { kind: string; url: string; token: string };
  } = {},
  fetchFn: unknown = jest.fn(),
) => {
  const queryEntities = jest.fn(async () => ({
    items: [
      {
        kind: 'Component',
        metadata: {
          name: 'svc',
          namespace: 'default',
          annotations: {
            'backstage.io/source-location':
              'url:https://github.com/acme/svc/tree/main/',
          },
        },
        spec: { owner: 'group:default/team' },
      },
    ],
    pageInfo: {},
  }));
  const provider = {
    type: 'github',
    supports: (h: string) => h === 'github.com',
    getInsightsFingerprint: jest.fn(async () => 'fp'),
    getRepositorySnapshot: jest.fn(async () => snapshot),
  };
  const wiring = createDecisionRecordsCatalog({
    config: new ConfigReader({
      integrations: { github: [{ host: 'github.com' }] },
      decisionRecords: { privacy: { identitySalt: 'unit-test-salt' } },
      techInsights: { repositoryInsights: insights },
    }),
    logger: { warn: jest.fn(), info: jest.fn(), debug: jest.fn() },
    createTaskRunner: jest.fn(() => ({
      run: jest.fn(async (t: { fn: () => Promise<void> }) => t.fn()),
    })) as any,
    urlReader: {} as any,
    catalogApi: { queryEntities, getEntityByRef: jest.fn() } as any,
    auth: { getOwnServiceCredentials: jest.fn(async () => ({})) } as any,
    discovery: {} as any,
    fetch: fetchFn as any,
    extraProviders: [provider as any],
    env: undefined,
    cwd: '/tmp',
  } as WiringDeps);
  return { wiring, provider };
};

describe('createDecisionRecordsCatalog and the repository insights provider', () => {
  it('T-REP-10 reads the Components from the catalog and writes one Resource per repository', async () => {
    const { wiring, provider } = wire();
    const applyMutation = jest.fn(async () => undefined);
    await wiring.insightsProvider!.connect({
      applyMutation,
      refresh: jest.fn(),
    } as any);
    expect(provider.getRepositorySnapshot).toHaveBeenCalledWith(
      expect.objectContaining({ owner: 'acme', name: 'svc' }),
      { windowDays: 90 },
    );
    const [{ entities }] = applyMutation.mock.calls[0] as any;
    expect(entities[0].entity).toMatchObject({
      kind: 'Resource',
      metadata: { name: 'svc' },
      spec: { type: 'repository-insights', owner: 'group:default/team' },
    });
  });

  it('T-REP-8 reads coverage through the configured quality reader, with the configured fetch', async () => {
    const fetchFn = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ totals: { coverage: 90 } }),
    }));
    const { wiring } = wire(
      {
        quality: {
          kind: 'codecov',
          url: 'https://c.example.com',
          token: 'tkn',
        },
      },
      fetchFn,
    );
    const applyMutation = jest.fn(async () => undefined);
    await wiring.insightsProvider!.connect({
      applyMutation,
      refresh: jest.fn(),
    } as any);
    const [{ entities }] = applyMutation.mock.calls[0] as any;
    expect(entities[0].entity.spec.insights.quality).toEqual({
      coveragePercent: 90,
    });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('T-REP-7 has no insights provider when it is switched off', () => {
    expect(wire({ enabled: false }).wiring.insightsProvider).toBeUndefined();
  });
});
