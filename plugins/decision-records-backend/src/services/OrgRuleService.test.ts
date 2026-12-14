import { TestDatabases } from '@backstage/backend-test-utils';
import { Knex } from 'knex';
import { resolve } from 'node:path';
import { OrgRuleService } from './OrgRuleService';

const databases = TestDatabases.create({ ids: ['SQLITE_3'] });

async function setup(known = ['pay'], events?: any) {
  const knex: Knex = await databases.init('SQLITE_3');
  await knex.migrate.latest({
    directory: resolve(__dirname, '../../migrations'),
  });
  return new OrgRuleService(knex, async id => known.includes(id), events);
}

describe('OrgRuleService', () => {
  it('T-BE-ORG-2 adds, lists (by priority) and removes rules for units that exist', async () => {
    const events = { publish: jest.fn(async () => {}) };
    const svc = await setup(['pay', 'fin'], events);
    const low = await svc.add('pay', { kind: 'github-topic', value: ' pay ' });
    const high = await svc.add('fin', {
      kind: 'central-path',
      value: 'docs/fin',
      priority: 10,
    });
    expect(low).toMatchObject({ unitId: 'pay', value: 'pay', priority: 100 });
    expect((await svc.list()).map(r => r.id)).toEqual([high.id, low.id]);
    expect((await svc.list('pay')).map(r => r.id)).toEqual([low.id]);
    await svc.remove('pay', low.id);
    expect(await svc.list('pay')).toEqual([]);
    expect(events.publish).toHaveBeenCalledWith({
      topic: 'decision-records.org-rules.changed',
      eventPayload: {},
    });
  });

  it('T-BE-ORG-3 validates the unit, the kind and the value; reports an unknown rule', async () => {
    const svc = await setup();
    await expect(
      svc.add('nope', { kind: 'github-topic', value: 'x' }),
    ).rejects.toThrow(/not found/);
    await expect(
      svc.add('pay', { kind: 'svn' as never, value: 'x' }),
    ).rejects.toThrow(/Rule kind/);
    await expect(
      svc.add('pay', { kind: 'github-topic', value: '  ' }),
    ).rejects.toThrow(/value is required/);
    await expect(svc.remove('pay', 'missing')).rejects.toThrow(/not found/);
  });

  it('a failing event bus never blocks a change, and the bus is optional', async () => {
    const failing = {
      publish: jest.fn(async () => {
        throw new Error('down');
      }),
    };
    const a = await setup(['pay'], failing);
    await expect(
      a.add('pay', { kind: 'github-topic', value: 'x' }),
    ).resolves.toBeDefined();
    expect(failing.publish).toHaveBeenCalled();
    const b = await setup();
    await expect(
      b.add('pay', { kind: 'github-topic', value: 'x' }),
    ).resolves.toBeDefined();
  });
});
