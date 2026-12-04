import { ConflictError, InputError, NotFoundError } from '@backstage/errors';
import type { OrgUnit } from '@backstage-community/plugin-org-units-common';
import type { Knex } from 'knex';

const CHANGED_TOPIC = 'org-units.changed';

/** The slice of Backstage's EventsService this class uses. */
export interface OrgEvents {
  publish(event: { topic: string; eventPayload: unknown }): Promise<unknown>;
}

/** The slice of Backstage's AuditorService this class uses. */
export interface OrgAuditor {
  createEvent(options: {
    eventId: string;
    meta?: Record<string, unknown>;
  }): Promise<{
    success(): Promise<void>;
    fail(options: { error: Error }): Promise<void>;
  }>;
}

export type OrgUnitInput = OrgUnit;

export type OrgUnitPatch = {
  name?: string;
  type?: OrgUnit['type'];
  parentId?: string | null;
  settings?: Record<string, unknown>;
};

interface Row {
  id: string;
  name: string;
  parent_id: string | null;
  type: OrgUnit['type'];
  settings: string | null;
}

function toUnit(r: Row): OrgUnit {
  return {
    id: r.id,
    name: r.name,
    type: r.type,
    ...(r.parent_id ? { parentId: r.parent_id } : {}),
    ...(r.settings
      ? { settings: JSON.parse(r.settings) as Record<string, unknown> }
      : {}),
  };
}

/** The organisation tree stored in the database. Shape is validated by the caller; this class enforces the tree rules. */
export class OrgUnitService {
  constructor(
    private readonly knex: Knex,
    private readonly events?: OrgEvents,
    private readonly auditor?: OrgAuditor,
    /** Ids of units that exist outside the database (app-config); they are valid parents. */
    private readonly externalIds: () => string[] = () => [],
  ) {}

  async list(): Promise<OrgUnit[]> {
    const rows = await this.knex<Row>('org_units')
      .select('id', 'name', 'parent_id', 'type', 'settings')
      .orderBy('id');
    return rows.map(toUnit);
  }

  async create(input: OrgUnitInput, actor: string): Promise<OrgUnit> {
    return this.audited(
      'org-unit-create',
      { id: input.id, actor },
      async () => {
        if (await this.knex('org_units').where({ id: input.id }).first())
          throw new ConflictError(`Org unit "${input.id}" already exists`);
        if (input.parentId) await this.requireParent(input.parentId);
        await this.knex('org_units').insert({
          id: input.id,
          name: input.name,
          type: input.type,
          parent_id: input.parentId ?? null,
          settings: input.settings ? JSON.stringify(input.settings) : null,
          created_by: actor,
        });
        return input;
      },
    );
  }

  async update(id: string, patch: OrgUnitPatch, actor: string): Promise<void> {
    await this.audited('org-unit-update', { id, actor }, async () => {
      const current = await this.knex<Row>('org_units').where({ id }).first();
      if (!current) throw new NotFoundError(`Org unit "${id}" not found`);
      const changes: Record<string, unknown> = {
        updated_at: this.knex.fn.now(),
      };
      if (patch.name !== undefined) changes.name = patch.name;
      if (patch.type !== undefined) changes.type = patch.type;
      if (patch.settings !== undefined)
        changes.settings = JSON.stringify(patch.settings);
      if (patch.parentId !== undefined) {
        if (patch.parentId !== null) {
          await this.requireParent(patch.parentId);
          await this.rejectCycle(id, patch.parentId);
        }
        changes.parent_id = patch.parentId;
      }
      await this.knex('org_units').where({ id }).update(changes);
    });
  }

  async remove(id: string, actor: string): Promise<void> {
    await this.audited('org-unit-delete', { id, actor }, async () => {
      if (!(await this.knex('org_units').where({ id }).first()))
        throw new NotFoundError(`Org unit "${id}" not found`);
      if (await this.knex('org_units').where({ parent_id: id }).first())
        throw new ConflictError(
          `Org unit "${id}" has children; move or delete them first`,
        );
      await this.knex('org_units').where({ id }).delete();
    });
  }

  private async requireParent(parentId: string): Promise<void> {
    if (
      !this.externalIds().includes(parentId) &&
      !(await this.knex('org_units').where({ id: parentId }).first())
    )
      throw new InputError(`Unknown parent org unit "${parentId}"`);
  }

  /** Walks up from the proposed parent; reaching `id` (or looping) means the move would create a cycle. */
  private async rejectCycle(id: string, parentId: string): Promise<void> {
    const seen = new Set<string>();
    for (let cur: string | null | undefined = parentId; cur; ) {
      if (cur === id || seen.has(cur))
        throw new ConflictError(
          `Org unit "${id}" cannot become its own ancestor`,
        );
      seen.add(cur);
      cur = (
        await this.knex<Row>('org_units').where({ id: cur }).first('parent_id')
      )?.parent_id;
    }
  }

  private async audited<T>(
    eventId: string,
    meta: Record<string, unknown>,
    fn: () => Promise<T>,
  ): Promise<T> {
    const audit = await this.auditor?.createEvent({ eventId, meta });
    try {
      const result = await fn();
      await this.changed();
      await audit?.success();
      return result;
    } catch (error) {
      await audit?.fail({ error: error as Error });
      throw error;
    }
  }

  private async changed(): Promise<void> {
    try {
      await this.events?.publish({ topic: CHANGED_TOPIC, eventPayload: {} });
    } catch {
      // Eventual consistency: readers also refresh on a schedule.
    }
  }
}
