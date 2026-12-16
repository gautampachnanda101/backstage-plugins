import { CatalogVisibility } from './CatalogVisibility';

const user = (ref: string) =>
  ({ principal: { type: 'user', userEntityRef: ref } } as any);
const service = { principal: { type: 'service', subject: 'x' } } as any;

/** a catalog where the named refs exist and may be seen by everyone, and `hidden` refs exist but not for this caller */
const catalogOf = (visible: string[]) => {
  const getEntitiesByRefs = jest.fn(
    async (req: { entityRefs: string[] }, _o: unknown) => ({
      items: req.entityRefs.map(r =>
        visible.includes(r) ? { kind: 'ADR' } : undefined,
      ),
    }),
  );
  return { getEntitiesByRefs };
};

describe('CatalogVisibility', () => {
  it('T-BE-VIS-1 answers with the refs the caller can read in the catalog, using the caller own credentials', async () => {
    const catalog = catalogOf(['adr:default/a', 'adr:default/c']);
    const vis = new CatalogVisibility(catalog);
    const caller = user('user:default/ann');
    const seen = await vis.visible(caller, [
      'adr:default/a',
      'adr:default/b',
      'adr:default/c',
    ]);
    expect([...seen].sort()).toEqual(['adr:default/a', 'adr:default/c']);
    expect(catalog.getEntitiesByRefs).toHaveBeenCalledWith(
      {
        entityRefs: ['adr:default/a', 'adr:default/b', 'adr:default/c'],
        fields: ['kind', 'metadata.name', 'metadata.namespace'],
      },
      { credentials: caller },
    );
  });

  it('T-BE-VIS-1 trusts a service caller with everything and does not ask the catalog', async () => {
    const catalog = catalogOf([]);
    const seen = await new CatalogVisibility(catalog).visible(service, [
      'adr:default/a',
    ]);
    expect([...seen]).toEqual(['adr:default/a']);
    expect(catalog.getEntitiesByRefs).not.toHaveBeenCalled();
  });

  it('T-BE-VIS-2 asks in chunks, so a large corpus is never one huge request', async () => {
    const refs = Array.from({ length: 7 }, (_, i) => `adr:default/r${i}`);
    const catalog = catalogOf(refs);
    const vis = new CatalogVisibility(catalog, { chunk: 3 });
    expect((await vis.visible(user('user:default/ann'), refs)).size).toBe(7);
    expect(
      catalog.getEntitiesByRefs.mock.calls.map(c => c[0].entityRefs.length),
    ).toEqual([3, 3, 1]);
  });

  it('T-BE-VIS-3 remembers a caller answers for a short time, asks only what it has not asked, and asks again when the time is up', async () => {
    let now = 0;
    const catalog = catalogOf(['adr:default/a', 'adr:default/b']);
    const vis = new CatalogVisibility(catalog, { ttlMs: 1000, now: () => now });
    const ann = user('user:default/ann');
    await vis.visible(ann, ['adr:default/a']);
    await vis.visible(ann, ['adr:default/a', 'adr:default/b']);
    expect(
      catalog.getEntitiesByRefs.mock.calls.map(c => c[0].entityRefs),
    ).toEqual([['adr:default/a'], ['adr:default/b']]);
    now = 2000;
    await vis.visible(ann, ['adr:default/a']);
    expect(catalog.getEntitiesByRefs).toHaveBeenCalledTimes(3);
  });

  it('T-BE-VIS-3 never shares one caller answers with another', async () => {
    const catalog = catalogOf(['adr:default/a']);
    const vis = new CatalogVisibility(catalog);
    await vis.visible(user('user:default/ann'), ['adr:default/a']);
    await vis.visible(user('user:default/bob'), ['adr:default/a']);
    expect(catalog.getEntitiesByRefs).toHaveBeenCalledTimes(2);
  });

  it('T-BE-VIS-3 keeps the memory bounded: the oldest caller is forgotten first', async () => {
    const catalog = catalogOf(['adr:default/a']);
    const vis = new CatalogVisibility(catalog, { maxCallers: 2 });
    for (const who of ['ann', 'bob', 'cy', 'ann'])
      await vis.visible(user(`user:default/${who}`), ['adr:default/a']);
    // ann was pushed out by cy, so the last call asked the catalog again
    expect(catalog.getEntitiesByRefs).toHaveBeenCalledTimes(4);
  });

  it('T-BE-VIS-4 fails the request when the catalog fails, and never answers "everything"', async () => {
    const catalog = {
      getEntitiesByRefs: jest.fn(async () => {
        throw new Error('catalog down');
      }),
    };
    await expect(
      new CatalogVisibility(catalog as any).visible(user('user:default/ann'), [
        'adr:default/a',
      ]),
    ).rejects.toThrow('catalog down');
  });
});
