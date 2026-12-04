import { z } from 'zod';
import { ruleSchema } from '../parser/rules';
import { validateFilePattern } from '../naming/filePattern';
import type { TemplateDefinition } from './types';

/** @public */
export const templateSchema: z.ZodType<TemplateDefinition> = z
  .object({
    id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    kind: z.enum(['ADR', 'RFC']),
    title: z.string().min(1),
    description: z.string(),
    source: z.enum(['builtin', 'extended', 'custom']),
    sections: z.array(
      z.object({
        heading: z.string().min(1),
        aliases: z.array(z.string()).optional(),
        required: z.boolean(),
        level: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
        minChars: z.number().int().min(1).max(500).optional(),
      }),
    ),
    frontmatter: z
      .array(
        z.object({
          field: z.string(),
          required: z.boolean(),
          description: z.string().optional(),
        }),
      )
      .optional(),
    phrases: z.array(z.string().min(1)).optional(),
    skeleton: z.string().min(1),
    statusFrom: z.enum(['frontmatter', 'section', 'either']),
    defaultLifecycle: z.string().optional(),
    defaultType: z
      .string()
      .regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/)
      .optional(),
    rules: z
      .array(ruleSchema)
      .max(50)
      .refine(rs => new Set(rs.map(r => r.code)).size === rs.length, {
        message: 'each rule needs its own code',
      })
      .optional(),
    disabledRules: z
      .array(z.string().regex(/^[A-Z][A-Z0-9_]*$/))
      .max(50)
      .optional(),
    naming: z
      .object({
        directory: z
          .string()
          .min(1)
          .refine(d => !d.startsWith('/') && !d.split('/').includes('..'), {
            message: 'the directory must be inside the repository',
          })
          .optional(),
        pattern: z
          .string()
          .superRefine((p, ctx) => {
            const problem = validateFilePattern(p);
            if (problem) ctx.addIssue({ code: 'custom', message: problem });
          })
          .optional(),
      })
      .strict()
      .optional(),
  })
  .refine(t => t.sections.length > 0 || (t.phrases?.length ?? 0) > 0, {
    message: 'a template needs sections or phrases',
  }) as z.ZodType<TemplateDefinition>;
