import { z } from 'zod';
import type { DecisionKind } from '../kinds/constants';
import { ruleSchema, type TemplateRule } from './rules';

const CODE = z.string().regex(/^[A-Z][A-Z0-9_]*$/);
const level = {
  /** Check codes that do not apply at this level. */
  disabled: z.array(CODE).max(50).optional(),
  /** Checks this level adds. A rule with the same code as one from a less specific level replaces it. */
  custom: z.array(ruleSchema).max(50).optional(),
};

/** The `decisionRecords.rules` configuration: checks at the level of all records, a kind, a type, and (on a template) the template. @public */
export const rulesConfigSchema = z
  .object({
    ...level,
    kinds: z
      .object({
        ADR: z.object(level).strict().optional(),
        RFC: z.object(level).strict().optional(),
      })
      .strict()
      .optional(),
    types: z
      .record(
        z.string().regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/),
        z
          .object({
            kind: z.enum(['ADR', 'RFC']),
            label: z.string().min(1).max(60).optional(),
            ...level,
          })
          .strict(),
      )
      .optional(),
  })
  .strict();

/** @public */
export type RulesConfig = z.infer<typeof rulesConfigSchema>;

/** @public */
export interface ResolvedRules {
  /** Codes that are not reported. */
  disabled: Set<string>;
  rules: TemplateRule[];
}

/**
 * The checks that apply to a record: all records, then its kind, its type, its template. A more specific level wins for a
 * code: its rule replaces the earlier one, and defining a rule switches the check on again where a less specific level
 * had switched it off. @public
 */
export function resolveRules(
  policy: RulesConfig | undefined,
  record: {
    kind: DecisionKind;
    type?: string;
    template?: { rules?: TemplateRule[]; disabledRules?: string[] };
  },
): ResolvedRules {
  const type = record.type ? policy?.types?.[record.type] : undefined;
  const levels: Array<{ disabled?: string[]; custom?: TemplateRule[] }> = [
    policy ?? {},
    policy?.kinds?.[record.kind] ?? {},
    type && type.kind === record.kind ? type : {},
    {
      disabled: record.template?.disabledRules,
      custom: record.template?.rules,
    },
  ];
  const disabled = new Set<string>();
  const rules = new Map<string, TemplateRule>();
  for (const l of levels) {
    for (const code of l.disabled ?? []) {
      disabled.add(code);
      rules.delete(code);
    }
    for (const r of l.custom ?? []) {
      disabled.delete(r.code);
      rules.set(r.code, r);
    }
  }
  return { disabled, rules: [...rules.values()] };
}
