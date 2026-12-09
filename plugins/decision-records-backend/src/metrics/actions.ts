import { InputError } from '@backstage/errors';
import { z } from 'zod';

/** What an action says to do, and how: `{what}` in the detail is replaced by the specifics (MET-CMP-3). */
export interface ActionText {
  label: string;
  detail: string;
}

/** One call to action for a problem: what to do, exactly what is wrong, and where to do it. */
export interface Action extends ActionText {
  code: string;
  link?: string;
}

/** Built-in calls to action; `decisionRecords.metrics.actions` may replace any of them (ADR018, CNV-VOC-1). */
export const DEFAULT_ACTIONS = {
  MISSING_REQUIRED_SECTION: {
    label: 'Add the missing sections',
    detail: 'Add {what} and describe each in a sentence or more.',
  },
  NO_STATUS: {
    label: 'Set a status',
    detail: 'Add a status to the frontmatter or a "Status" section. {what}',
  },
  UNKNOWN_STATUS: {
    label: 'Use a known status',
    detail: 'Change the status to one of the lifecycle statuses. {what}',
  },
  NO_TITLE: {
    label: 'Add a title',
    detail: 'Start the record with a heading. {what}',
  },
  NO_NUMBER: {
    label: 'Number the record',
    detail: 'Put the number in the file name. {what}',
  },
  LOW_COMPLETENESS: {
    label: 'Complete the record',
    detail: '{what}',
  },
  SLA_AT_RISK: {
    label: 'Ask for a review',
    detail:
      'This pull request has waited {what}. Ask a reviewer before it passes its limit.',
  },
  SLA_BREACHED: {
    label: 'Ask for a review',
    detail:
      'This pull request has waited {what}, past its limit. Ask a reviewer now.',
  },
  ORPHAN: {
    label: 'Link this record',
    detail: 'Link this record to {what}.',
  },
  UNIMPLEMENTED: {
    label: 'Record how it is carried out',
    detail:
      'Write an ADR that implements this accepted RFC and link it with "implementsRfc".',
  },
  BROKEN_LINK: {
    label: 'Fix the broken link',
    detail: '{what}',
  },
} satisfies Record<string, ActionText>;

const GENERIC: ActionText = { label: 'Fix this finding', detail: '{what}' };

/** The calls to action in force: the defaults, with the configured changes on top. */
export class ActionCatalogue {
  private readonly overrides: Record<string, Partial<ActionText>>;

  constructor(overrides: Record<string, Partial<ActionText>> = {}) {
    this.overrides = overrides;
  }

  action(code: string, what: string, link?: string): Action {
    const text = {
      ...((DEFAULT_ACTIONS as Record<string, ActionText>)[code] ?? GENERIC),
      ...this.overrides[code],
    };
    return {
      code,
      label: text.label,
      detail: text.detail.replace('{what}', what).trim(),
      ...(link ? { link } : {}),
    };
  }
}

const actionsSchema = z.record(
  z.string(),
  z
    .object({ label: z.string().optional(), detail: z.string().optional() })
    .strict(),
);

/** Validates `decisionRecords.metrics.actions`. */
export function actionsFromConfig(
  raw: unknown,
): Record<string, Partial<ActionText>> {
  if (raw === undefined) return {};
  const parsed = actionsSchema.safeParse(raw);
  if (!parsed.success) {
    throw new InputError(
      `decisionRecords.metrics.actions is not valid: ${parsed.error.issues[0].message}`,
    );
  }
  return parsed.data;
}
