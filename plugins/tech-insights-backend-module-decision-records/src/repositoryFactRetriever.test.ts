import { createRepositoryFactRetriever } from './repositoryFactRetriever';
import { startCatalog } from './testServer';

const insights = {
  collectedAt: '2026-12-01T00:00:00.000Z',
  headSha: 'h',
  windowDays: 90,
  pullRequests: { openPullRequests: 2, mergedPerWeek: 1 },
  branches: {
    staleBranchCount: 0,
    unmergedBranchCount: 0,
    commitsPerWeek: 1,
    changedFilesPerWeek: 1,
  },
  ownership: { activeAuthors: 1, hasCatalogOwner: true },
};
const resource = (name: string, annotations?: Record<string, string>) => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: {
    name,
    namespace: 'default',
    ...(annotations ? { annotations } : {}),
  },
  spec: { type: 'repository-insights', owner: 'u', insights },
});
const ctxWith = () =>
  ({
    discovery: { getBaseUrl: async () => 'http://catalog/api/catalog' },
    auth: {
      getOwnServiceCredentials: async () => ({ principal: 'self' }),
      getPluginRequestToken: jest.fn(async () => ({ token: 'tok' })),
    },
  } as never);

describe('repository fact retriever', () => {
  it('T-REP-7 describes itself: id, the Component filter and a described schema entry for every fact', () => {
    const r = createRepositoryFactRetriever({});
    expect(r.id).toBe('repositoryFactRetriever');
    expect(r.entityFilter).toEqual([{ kind: 'component' }]);
    expect(Object.keys(r.schema)).toEqual(
      expect.arrayContaining([
        'openPullRequests',
        'medianHoursToFirstReview',
        'defaultBranchCiPassing',
        'staleBranchCount',
        'busFactor',
        'hotspots',
        'coveragePercent',
      ]),
    );
    for (const s of Object.values(r.schema)) expect(s.description).toBeTruthy();
  });

  it('T-REP-7 reads every page of the insights resources with its own service token and attaches the facts to the Component', async () => {
    const queryEntities = jest
      .fn()
      .mockResolvedValueOnce({
        items: [
          resource('svc-a', {
            'decisions.backstage.io/component': 'component:team/svc-a',
          }),
        ],
        pageInfo: { nextCursor: 'c2' },
      })
      .mockResolvedValueOnce({
        items: [
          { ...resource('svc-b'), metadata: { name: 'svc-b' } },
          { ...resource('bad'), spec: { type: 'repository-insights' } },
        ],
        pageInfo: {},
      });
    const ctx = ctxWith();
    const facts = await createRepositoryFactRetriever({
      catalogFor: () => ({ queryEntities } as never),
    }).handler(ctx);
    expect(facts.map(f => f.entity)).toEqual([
      { namespace: 'team', kind: 'component', name: 'svc-a' },
      { namespace: 'default', kind: 'component', name: 'svc-b' },
    ]);
    expect(facts[0].facts).toMatchObject({ openPullRequests: 2 });
    expect(facts[0].facts).not.toHaveProperty('busFactor');
    expect(queryEntities.mock.calls[0][0].filter).toEqual([
      { kind: 'resource', 'spec.type': 'repository-insights' },
    ]);
    expect(queryEntities.mock.calls[0][1]).toEqual({ token: 'tok' });
  });

  it('T-REP-7 by default talks to the catalog through discovery', async () => {
    const catalog = await startCatalog({
      items: [resource('svc')],
      totalItems: 1,
      pageInfo: {},
    });
    try {
      const ctx = {
        ...(ctxWith() as object),
        discovery: { getBaseUrl: async () => catalog.base },
      } as never;
      const facts = await createRepositoryFactRetriever({}).handler(ctx);
      expect(facts).toHaveLength(1);
      expect(catalog.urls[0]).toContain('/api/catalog/entities/by-query');
    } finally {
      await catalog.stop();
    }
  });
});
