import { InputError, NotFoundError } from '@backstage/errors';
import type { OrgRule } from '@backstage-community/plugin-decision-records-node';
import type { Knex } from 'knex';
import { randomUUID } from 'node:crypto';

const RULE_KINDS: OrgRule['kind'][] = [
  'central-path',
  'github-topic',
  'gitlab-group',
  'bitbucket-project',
  'azure-project',
];
const RULES_CHANGED_TOPIC = 'decision-records.org-rules.changed';

/** The slice of Backstage's EventsService this class uses. */
export interface RuleEvents {
  publish(event: { topic: string; eventPayload: unknown }): Promise<unknown>;
}

/** Repo-mapping rules: which repositories and paths belong to which org unit (BE-ORG-4). The units live in the org-units plugin. */
export class OrgRuleService {
  constructor(
    private readonly knex: Knex,
    /** Whether a unit with this id exists in the org tree. */
    private readonly unitExists: (id: string) => Promise<boolean>,
    private readonly events?: RuleEvents,
  ) {}

  async list(unitId?: string): Promise<OrgRule[]> {
    const q = this.knex('org_unit_rules')
      .select('id', 'unit_id', 'kind', 'value', 'priority')
      .orderBy([{ column: 'priority' }, { column: 'id' }]);
    const rows = await (unitId ? q.where({ unit_id: unitId }) : q);
    return rows.map(
      (r: {
        id: string;
        unit_id: string;
        kind: OrgRule['kind'];
        value: string;
        priority: number;
      }) => ({
        id: r.id,
        unitId: r.unit_id,
        kind: r.kind,
        value: r.value,
        priority: r.priority,
      }),
    );
  }

  async add(
    unitId: string,
    rule: { kind: OrgRule['kind']; value: string; priority?: number },
  ): Promise<OrgRule> {
    if (!(await this.unitExists(unitId)))
      throw new NotFoundError(`Org unit "${unitId}" not found`);
    if (!RULE_KINDS.includes(rule.kind))
      throw new InputError(`Rule kind must be one of ${RULE_KINDS.join(', ')}`);
    if (!rule.value?.trim()) throw new InputError('Rule value is required');
    const created: OrgRule = {
      id: randomUUID(),
      unitId,
      kind: rule.kind,
      value: rule.value.trim(),
      priority: rule.priority ?? 100,
    };
    await this.knex('org_unit_rules').insert({
      id: created.id,
      unit_id: unitId,
      kind: created.kind,
      value: created.value,
      priority: created.priority,
    });
    await this.changed();
    return created;
  }

  async remove(unitId: string, ruleId: string): Promise<void> {
    if (
      !(await this.knex('org_unit_rules')
        .where({ id: ruleId, unit_id: unitId })
        .delete())
    )
      throw new NotFoundError(`Rule "${ruleId}" not found`);
    await this.changed();
  }

  private async changed(): Promise<void> {
    try {
      await this.events?.publish({
        topic: RULES_CHANGED_TOPIC,
        eventPayload: {},
      });
    } catch {
      // Eventual consistency: the catalog also refreshes the org mapping on a schedule (ADR020).
    }
  }
}
