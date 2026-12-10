import { InputError } from '@backstage/errors';
import { z } from 'zod';

/** How one table starts: sorted by a column, and without some columns (MET-TBL-1). */
export interface TableSetting {
  defaultSort?: { column: string; descending?: boolean };
  hide?: string[];
}
export type TableSettings = Record<string, TableSetting>;

const id = z.string().regex(/^[a-z][a-z0-9-]{0,63}$/);

/** Validates `decisionRecords.tables`. */
export function tableSettingsFromConfig(raw: unknown): TableSettings {
  if (raw === undefined) return {};
  const parsed = z
    .record(
      id,
      z
        .object({
          defaultSort: z
            .object({ column: id, descending: z.boolean().optional() })
            .strict()
            .optional(),
          hide: z.array(id).max(20).optional(),
        })
        .strict(),
    )
    .safeParse(raw);
  if (!parsed.success) {
    throw new InputError(
      `decisionRecords.tables is not valid: ${parsed.error.issues[0].message}`,
    );
  }
  return parsed.data;
}
