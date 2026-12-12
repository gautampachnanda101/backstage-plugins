import { makeApi } from '.';

describe('makeApi', () => {
  it('rejects every call that a test did not stub, so missing stubs fail loudly', async () => {
    const api = makeApi();
    const ref = { kind: 'ADR', namespace: 'default', name: 'x' };
    await expect(api.dashboard()).rejects.toThrow('not stubbed');
    await expect(api.adoption()).rejects.toThrow('not stubbed');
    await expect(api.healthPage({})).rejects.toThrow('not stubbed');
    await expect(api.recordBody(ref)).rejects.toThrow('not stubbed');
    await expect(api.recordHealth(ref)).rejects.toThrow('not stubbed');
    expect(await api.savedSearches.list()).toEqual([]);
    expect(await api.savedSearches.remove('x')).toBeUndefined();
    await expect(
      api.savedSearches.save({ name: 'x', query: {}, shared: false }),
    ).rejects.toThrow('not stubbed');
    expect(await api.orgUnits()).toEqual([]);
  });
});
