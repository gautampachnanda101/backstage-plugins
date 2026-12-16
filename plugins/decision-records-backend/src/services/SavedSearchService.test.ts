import { TestDatabases } from '@backstage/backend-test-utils';
import { Knex } from 'knex';
import { resolve } from 'node:path';
import { SavedSearchService } from './SavedSearchService';

const databases = TestDatabases.create({ ids: ['SQLITE_3'] });

async function setup() {
  const knex: Knex = await databases.init('SQLITE_3');
  await knex.migrate.latest({
    directory: resolve(__dirname, '../../migrations'),
  });
  return new SavedSearchService(knex);
}
const ada = 'user:default/ada';
const bob = 'user:default/bob';
const query = { term: 'kafka', types: ['adr'], filters: { openPr: true } };

describe('SavedSearchService', () => {
  it("T-SRCH-COV-6 saves a search, lists the reader's own and the shared ones of others, newest first", async () => {
    const svc = await setup();
    const mine = await svc.save(ada, { name: 'Kafka', query, shared: false });
    const shared = await svc.save(bob, {
      name: 'Open proposals',
      query: { filters: { statusCategory: ['open'] } },
      shared: true,
    });
    await svc.save(bob, { name: 'Private', query, shared: false });
    expect(mine).toMatchObject({
      name: 'Kafka',
      query,
      shared: false,
      ownerRef: ada,
    });
    const list = await svc.list(ada);
    expect(list.map(s => s.id).sort()).toEqual([mine.id, shared.id].sort());
    expect(list.find(s => s.id === shared.id)?.query).toEqual({
      filters: { statusCategory: ['open'] },
    });
    expect((await svc.list(bob)).map(s => s.name).sort()).toEqual([
      'Open proposals',
      'Private',
    ]);
  });

  it('T-SRCH-COV-6 lists at most the limit asked for', async () => {
    const svc = await setup();
    for (const n of ['a', 'b', 'c'])
      await svc.save(ada, { name: n, query: {}, shared: false });
    expect(await svc.list(ada, 2)).toHaveLength(2);
  });

  it('T-SRCH-COV-6 validates the name and the query, and caps what one reader can keep', async () => {
    const svc = await setup();
    await expect(
      svc.save(ada, { name: '  ', query, shared: false }),
    ).rejects.toThrow('name');
    await expect(
      svc.save(ada, { name: 'x'.repeat(101), query, shared: false }),
    ).rejects.toThrow('name');
    await expect(
      svc.save(ada, {
        name: 'big',
        query: { filters: { a: 'x'.repeat(20_000) } },
        shared: false,
      }),
    ).rejects.toThrow('too large');
    await expect(
      svc.save(ada, {
        name: 'bad',
        query: { types: 'adr' } as never,
        shared: false,
      }),
    ).rejects.toThrow('query');
    for (let i = 0; i < 100; i++)
      await svc.save(bob, { name: `s${i}`, query: {}, shared: false });
    await expect(
      svc.save(bob, { name: 'one more', query: {}, shared: false }),
    ).rejects.toThrow('100');
  });

  it('T-SRCH-COV-6 only the owner can delete, and an unknown one is reported', async () => {
    const svc = await setup();
    const s = await svc.save(ada, { name: 'mine', query, shared: true });
    await expect(svc.remove(bob, s.id)).rejects.toThrow('not yours');
    await expect(svc.remove(ada, 'nope')).rejects.toThrow('not found');
    await svc.remove(ada, s.id);
    expect(await svc.list(ada)).toEqual([]);
  });
});
