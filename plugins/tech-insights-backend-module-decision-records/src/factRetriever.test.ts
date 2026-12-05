import { createDecisionFactRetriever } from './factRetriever';
import { startCatalog } from './testServer';

const entity = (name: string, kind = 'ADR', spec: object = {}) => ({
  apiVersion: 'decisionrecords.backstage.io/v1alpha1',
  kind,
  metadata: { name, namespace: 'default' },
  spec,
});
const ctxWith = () =>
  ({
    discovery: { getBaseUrl: async () => 'http://catalog/api/catalog' },
    auth: {
      getOwnServiceCredentials: async () => ({ principal: 'self' }),
      getPluginRequestToken: jest.fn(async () => ({ token: 'tok' })),
    },
  } as never);
const now = () => new Date('2026-12-04T00:00:00Z');

describe('decision fact retriever', () => {
  it('T-TI-RET-1 describes itself: id, filter and a schema entry for every fact', () => {
    const r = createDecisionFactRetriever({ staleProposalDays: 30 });
    expect(r.id).toBe('decisionRecordsFactRetriever');
    expect(r.entityFilter).toEqual([{ kind: 'adr' }, { kind: 'rfc' }]);
    expect(Object.keys(r.schema)).toEqual(
      expect.arrayContaining([
        'daysSinceLastActivity',
        'isStaleOpen',
        'reviewedBeforeMerge',
        'hasOwner',
        'participantCount',
        'reviewerCount',
        'commenterCount',
        'hoursToFirstReview',
      ]),
    );
    for (const s of Object.values(r.schema)) expect(s.description).toBeTruthy();
  });

  it('T-TI-RET-2 reads every page of ADRs and RFCs with its own service token and returns facts per entity', async () => {
    const queryEntities = jest
      .fn()
      .mockResolvedValueOnce({
        items: [
          entity('a1', 'ADR', {
            statusCategory: 'open',
            owner: 'group:default/t',
          }),
        ],
        pageInfo: { nextCursor: 'c2' },
      })
      .mockResolvedValueOnce({
        items: [{ ...entity('r1', 'RFC'), metadata: { name: 'r1' } }],
        pageInfo: {},
      });
    const ctx = ctxWith();
    const r = createDecisionFactRetriever({
      staleProposalDays: 30,
      catalogFor: () => ({ queryEntities } as never),
      now,
    });
    const facts = await r.handler(ctx);
    expect(facts.map(f => f.entity)).toEqual([
      { namespace: 'default', kind: 'ADR', name: 'a1' },
      { namespace: 'default', kind: 'RFC', name: 'r1' },
    ]);
    expect(facts[0].facts).toMatchObject({
      hasOwner: true,
      statusCategory: 'open',
    });
    expect(queryEntities).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        filter: [{ kind: 'adr' }, { kind: 'rfc' }],
        limit: 200,
      }),
      { token: 'tok' },
    );
    expect(queryEntities).toHaveBeenNthCalledWith(
      2,
      { cursor: 'c2', limit: 200 },
      { token: 'tok' },
    );
    expect((ctx as any).auth.getPluginRequestToken).toHaveBeenCalledWith(
      expect.objectContaining({ targetPluginId: 'catalog' }),
    );
  });

  it('T-TI-RET-3 by default talks to the catalog through discovery', async () => {
    const catalog = await startCatalog({
      items: [entity('a1')],
      totalItems: 1,
      pageInfo: {},
    });
    try {
      const ctx = {
        ...(ctxWith() as object),
        discovery: { getBaseUrl: async () => catalog.base },
      } as never;
      const facts = await createDecisionFactRetriever({
        staleProposalDays: 30,
      }).handler(ctx);
      expect(facts).toHaveLength(1);
      expect(catalog.urls[0]).toContain('/api/catalog/entities/by-query');
    } finally {
      await catalog.stop();
    }
  });
});
