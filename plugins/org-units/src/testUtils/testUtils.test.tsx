import { makeApi } from '.';

describe('makeApi', () => {
  it('rejects every call that a test did not stub, so missing stubs fail loudly', async () => {
    const api = makeApi();
    expect(await api.list()).toEqual([]);
    await expect(
      api.create({ id: 'a', name: 'A', type: 'org' }),
    ).rejects.toThrow('not stubbed');
    await expect(api.remove('a')).rejects.toThrow('not stubbed');
  });
});
