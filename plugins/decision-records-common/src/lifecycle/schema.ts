import { z } from 'zod';
import { STATUS_CATEGORIES } from './types';
import type { Lifecycle } from './types';

const kebab = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const statusSchema = z.object({
  id: z.string().regex(kebab),
  label: z.string().min(1),
  category: z.enum(STATUS_CATEGORIES),
  synonyms: z.array(z.string().min(1)).optional(),
  description: z.string().optional(),
});

/** @public */
export const lifecycleSchema: z.ZodType<Lifecycle> = z
  .object({
    id: z.string().regex(kebab),
    kind: z.enum(['ADR', 'RFC']),
    title: z.string().min(1),
    statuses: z.array(statusSchema).min(1),
    initial: z.string(),
    transitions: z.record(z.array(z.string())).optional(),
  })
  .superRefine((l, ctx) => {
    const ids = l.statuses.map(s => s.id);
    if (new Set(ids).size !== ids.length) {
      ctx.addIssue({ code: 'custom', message: 'status ids must be unique' });
    }
    if (!l.statuses.some(s => s.category === 'open')) {
      ctx.addIssue({
        code: 'custom',
        message: 'at least one status must have category "open"',
      });
    }
    if (!ids.includes(l.initial)) {
      ctx.addIssue({
        code: 'custom',
        message: `initial "${l.initial}" is not a status of the lifecycle`,
      });
    }
    for (const [from, targets] of Object.entries(l.transitions ?? {})) {
      for (const id of [from, ...targets]) {
        if (!ids.includes(id)) {
          ctx.addIssue({
            code: 'custom',
            message: `transition references unknown status "${id}"`,
          });
        }
      }
    }
  }) as z.ZodType<Lifecycle>;
