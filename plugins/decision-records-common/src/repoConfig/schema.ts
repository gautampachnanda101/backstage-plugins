import { z } from 'zod';

const safePath = z
  .string()
  .min(1)
  .max(200)
  .refine(p => !p.startsWith('/') && !p.split('/').includes('..'), {
    message: 'path must be relative and must not contain ".."',
  });

const scopeSchema = z
  .object({
    id: z
      .string()
      .regex(/^[a-z0-9][a-z0-9-]{0,40}$/)
      .optional(),
    kind: z.enum(['ADR', 'RFC']),
    path: safePath,
    template: z.string().optional(),
    lifecycle: z.string().optional(),
    numbering: z.enum(['sequential', 'date', 'none']).default('sequential'),
    numberingScope: z.enum(['directory', 'scope', 'repo']).default('scope'),
    org: z.string().optional(),
    owner: z.string().optional(),
    decisionFor: z.array(z.string()).max(50).optional(),
    tags: z.array(z.string()).max(30).optional(),
  })
  .strict();

/** @public */
export const repoConfigSchema = z
  .object({
    version: z.literal(1).default(1),
    records: z.array(scopeSchema).max(100).optional(),
    authoring: z
      .object({
        mode: z.enum(['readonly', 'pr', 'db']).optional(),
        target: z.enum(['central', 'component', 'ask']).optional(),
      })
      .strict()
      .optional(),
    location: z.enum(['central', 'service']).optional(),
    org: z.string().optional(),
    owner: z.string().optional(),
    tags: z.array(z.string()).max(30).optional(),
    publish: z
      .object({
        confluence: z
          .object({
            enabled: z.boolean().optional(),
            space: z.string().optional(),
            parentPageId: z.string().optional(),
            mode: z.enum(['auto', 'manual']).optional(),
          })
          .strict()
          .optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

/** @public */
export type RepoConfig = z.infer<typeof repoConfigSchema>;
/** @public */
export type RepoScope = NonNullable<RepoConfig['records']>[number] & {
  id: string;
};
