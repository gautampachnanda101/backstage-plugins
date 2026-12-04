import { TestDatabases } from '@backstage/backend-test-utils';
import { Knex } from 'knex';
import { resolve } from 'node:path';
import { OrgUnitService } from './OrgUnitService';

const databases = TestDatabases.create({ ids: ['SQLITE_3'] });
const events = { publish: jest.fn(async () => {}) };
const audit = {
  createEvent: jest.fn(async () => ({
    success: jest.fn(async () => {}),
    fail: jest.fn(async () => {}),
  })),
};

async function setup(withExtras = true) {
  const knex: Knex = await databases.init('SQLITE_3');
  await knex.migrate.latest({
    directory: resolve(__dirname, '../migrations'),
  });
  return {
    knex,
    svc: withExtras
      ? new OrgUnitService(knex, events, audit as never)
      : new OrgUnitService(knex),
  };
}

describe('OrgUnitService', () => {
  beforeEach(() => {
    events.publish.mockClear();
    audit.createEvent.mockClear();
  });

  it('T-OU-SVC-1 creates and lists units, with settings and parents', async () => {
    const { svc } = await setup();
    await svc.create({ id: 'fin', name: 'Fintech', type: 'org' }, 'u');
    await svc.create(
      {
        id: 'pay',
        name: 'Payments',
        type: 'sub-org',
        parentId: 'fin',
        settings: { mode: 'pr' },
      },
      'u',
    );
    expect(await svc.list()).toEqual([
      { id: 'fin', name: 'Fintech', type: 'org' },
      {
        id: 'pay',
        name: 'Payments',
        type: 'sub-org',
        parentId: 'fin',
        settings: { mode: 'pr' },
      },
    ]);
    await svc.update('fin', { name: 'Fintech Co' }, 'u');
    expect((await svc.list())[0].name).toBe('Fintech Co');
    expect(events.publish).toHaveBeenCalledWith({
      topic: 'org-units.changed',
      eventPayload: {},
    });
  });

  it('T-OU-SVC-2 refuses duplicates and unknown parents', async () => {
    const { svc } = await setup();
    await svc.create({ id: 'fin', name: 'Fintech', type: 'org' }, 'u');
    await expect(
      svc.create({ id: 'fin', name: 'dup', type: 'org' }, 'u'),
    ).rejects.toThrow(/already exists/);
    await expect(
      svc.create({ id: 'x', name: 'x', type: 'team', parentId: 'nope' }, 'u'),
    ).rejects.toThrow(/Unknown parent/);
  });

  it('T-OU-SVC-3 renames, re-parents and rejects cycles', async () => {
    const { svc } = await setup();
    await svc.create({ id: 'a', name: 'A', type: 'org' }, 'u');
    await svc.create(
      { id: 'b', name: 'B', type: 'sub-org', parentId: 'a' },
      'u',
    );
    await svc.create({ id: 'c', name: 'C', type: 'team', parentId: 'b' }, 'u');
    await svc.update(
      'c',
      { name: 'Cee', type: 'sub-org', settings: { k: 1 }, parentId: 'a' },
      'u',
    );
    expect((await svc.list()).find(u => u.id === 'c')).toEqual({
      id: 'c',
      name: 'Cee',
      type: 'sub-org',
      parentId: 'a',
      settings: { k: 1 },
    });
    await svc.update('c', { parentId: null }, 'u');
    expect(
      (await svc.list()).find(u => u.id === 'c')?.parentId,
    ).toBeUndefined();
    await expect(svc.update('a', { parentId: 'b' }, 'u')).rejects.toThrow(
      /own ancestor/,
    );
    await expect(svc.update('a', { parentId: 'a' }, 'u')).rejects.toThrow(
      /own ancestor/,
    );
    await expect(svc.update('a', { parentId: 'zzz' }, 'u')).rejects.toThrow(
      /Unknown parent/,
    );
    await expect(svc.update('zzz', { name: 'x' }, 'u')).rejects.toThrow(
      /not found/,
    );
  });

  it('T-OU-SVC-4 stops a cycle that loops through existing data', async () => {
    const { svc, knex } = await setup();
    await svc.create({ id: 'a', name: 'A', type: 'org' }, 'u');
    await svc.create({ id: 'b', name: 'B', type: 'team', parentId: 'a' }, 'u');
    await svc.create({ id: 'z', name: 'Z', type: 'team' }, 'u');
    // a corrupt loop a -> b -> a, written around the service
    await knex('org_units').where({ id: 'a' }).update({ parent_id: 'b' });
    await expect(svc.update('z', { parentId: 'a' }, 'u')).rejects.toThrow(
      /own ancestor/,
    );
  });

  it('T-OU-SVC-5 deletes leaves, refuses parents, and reports unknown ids', async () => {
    const { svc } = await setup();
    await svc.create({ id: 'a', name: 'A', type: 'org' }, 'u');
    await svc.create({ id: 'b', name: 'B', type: 'team', parentId: 'a' }, 'u');
    await expect(svc.remove('a', 'u')).rejects.toThrow(/has children/);
    await svc.remove('b', 'u');
    await svc.remove('a', 'u');
    expect(await svc.list()).toEqual([]);
    await expect(svc.remove('a', 'u')).rejects.toThrow(/not found/);
  });

  it('T-OU-SVC-6 audits every write, and a failing event bus never blocks a change', async () => {
    const { svc } = await setup();
    events.publish.mockRejectedValueOnce(new Error('bus down'));
    await svc.create({ id: 'a', name: 'A', type: 'org' }, 'u');
    expect(audit.createEvent).toHaveBeenCalledWith({
      eventId: 'org-unit-create',
      meta: { id: 'a', actor: 'u' },
    });
    const failed = { success: jest.fn(), fail: jest.fn(async () => {}) };
    audit.createEvent.mockResolvedValueOnce(failed as never);
    await expect(
      svc.create({ id: 'a', name: 'again', type: 'org' }, 'u'),
    ).rejects.toThrow();
    expect(failed.fail).toHaveBeenCalled();
    expect(failed.success).not.toHaveBeenCalled();
  });

  it('T-OU-SVC-8 accepts a unit declared in config as a parent', async () => {
    const knex: Knex = await databases.init('SQLITE_3');
    await knex.migrate.latest({
      directory: resolve(__dirname, '../migrations'),
    });
    const svc = new OrgUnitService(knex, undefined, undefined, () => ['acme']);
    await svc.create(
      { id: 'ops', name: 'Ops', type: 'team', parentId: 'acme' },
      'u',
    );
    expect((await svc.list())[0].parentId).toBe('acme');
    await svc.update('ops', { parentId: null }, 'u');
    await svc.update('ops', { parentId: 'acme' }, 'u');
    await expect(
      svc.create({ id: 'x', name: 'x', type: 'team', parentId: 'nope' }, 'u'),
    ).rejects.toThrow(/Unknown parent/);
  });

  it('T-OU-SVC-7 works without an event bus or auditor', async () => {
    const { svc } = await setup(false);
    await svc.create({ id: 'a', name: 'A', type: 'org' }, 'u');
    expect(await svc.list()).toHaveLength(1);
  });
});
