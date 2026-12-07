import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { techInsightsFactRetrieversExtensionPoint } from '@backstage-community/plugin-tech-insights-node';
import { techInsightsModuleDecisionRecords } from './module';
import { startCatalog } from './testServer';
import defaultExport from './index';

describe('techInsightsModuleDecisionRecords', () => {
  const boot = async (data: object) => {
    const addFactRetrievers = jest.fn();
    await startTestBackend({
      extensionPoints: [
        [techInsightsFactRetrieversExtensionPoint, { addFactRetrievers }],
      ],
      features: [
        techInsightsModuleDecisionRecords,
        mockServices.rootConfig.factory({ data }),
      ],
    });
    return addFactRetrievers;
  };

  it('T-TI-MOD-1 registers the decision and the repository fact retrievers, and is the default export', async () => {
    const add = await boot({});
    expect(add).toHaveBeenCalledWith({
      decisionRecordsFactRetriever: expect.objectContaining({
        id: 'decisionRecordsFactRetriever',
      }),
      repositoryFactRetriever: expect.objectContaining({
        id: 'repositoryFactRetriever',
      }),
    });
    expect(defaultExport).toBe(techInsightsModuleDecisionRecords);
  });

  it('T-TI-MOD-2 uses the configured stale limit, and 30 days when none is configured', async () => {
    const idle = new Date(Date.now() - 10 * 86_400_000).toISOString();
    const catalog = await startCatalog({
      items: [
        {
          apiVersion: 'decisionrecords.backstage.io/v1alpha1',
          kind: 'ADR',
          metadata: { name: 'a1', namespace: 'default' },
          spec: {
            statusCategory: 'open',
            activity: { commitCount: 1, lastCommitAt: idle, prs: [] },
          },
        },
      ],
      totalItems: 1,
      pageInfo: {},
    });
    const ctx = {
      discovery: { getBaseUrl: async () => catalog.base },
      auth: {
        getOwnServiceCredentials: async () => ({}),
        getPluginRequestToken: async () => ({ token: 't' }),
      },
    } as never;
    try {
      const stale = async (data: object) => {
        const add = await boot(data);
        const retriever = add.mock.calls[0][0].decisionRecordsFactRetriever;
        return (await retriever.handler(ctx))[0].facts.isStaleOpen;
      };
      expect(
        await stale({ decisionRecords: { metrics: { staleProposalDays: 7 } } }),
      ).toBe(true);
      expect(await stale({})).toBe(false);
    } finally {
      await catalog.stop();
    }
  });
});
