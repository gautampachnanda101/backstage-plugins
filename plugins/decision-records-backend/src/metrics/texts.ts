import { InputError } from '@backstage/errors';
import { z } from 'zod';

/** A configured replacement for the wording of one check or factor (MET-TXT-1). `detailNotMet` is for the factors that are met or not. */
export interface TextOverride {
  label?: string;
  detail?: string;
  detailNotMet?: string;
}
export type TextOverrides = Record<string, TextOverride>;

/** Replaces `{name}` with its value. A name that is not known is left as written, so a typo shows up on the page. */
export function fill(
  template: string,
  vars: Record<string, string | number>,
): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    name in vars ? String(vars[name]) : whole,
  );
}

const label = z.string().min(1).max(80);
const sentence = z.string().min(1).max(300);

/**
 * Validates the wording a company sets for a set of named parts (health checks, impact factors). Only the known names are
 * accepted, so a misspelt name fails at startup, naming the setting (MET-TXT-1).
 */
export function overridesFromConfig(
  raw: unknown,
  path: string,
  ids: readonly string[],
  withNotMet: boolean,
): TextOverrides {
  if (raw === undefined) return {};
  const one = z
    .object({
      label: label.optional(),
      detail: sentence.optional(),
      ...(withNotMet ? { detailNotMet: sentence.optional() } : {}),
    })
    .strict();
  const parsed = z
    .object(Object.fromEntries(ids.map(id => [id, one.optional()])))
    .strict()
    .safeParse(raw);
  if (!parsed.success) {
    throw new InputError(
      `${path} is not valid: ${parsed.error.issues[0].message}`,
    );
  }
  return parsed.data as TextOverrides;
}

/** The explanatory paragraphs of the Quality page (MET-TXT-3). */
export const PAGE_NOTES = [
  'compliance',
  'sla',
  'links',
  'impact',
  'beforeAfter',
] as const;
export type PageNotes = Partial<Record<(typeof PAGE_NOTES)[number], string>>;

/** Validates `decisionRecords.metrics.pages`. */
export function pageNotesFromConfig(raw: unknown): PageNotes {
  if (raw === undefined) return {};
  const parsed = z
    .object(
      Object.fromEntries(
        PAGE_NOTES.map(k => [k, z.string().min(1).max(600).optional()]),
      ),
    )
    .strict()
    .safeParse(raw);
  if (!parsed.success) {
    throw new InputError(
      `decisionRecords.metrics.pages is not valid: ${parsed.error.issues[0].message}`,
    );
  }
  return parsed.data as PageNotes;
}

const DEFAULT_PAGE_NOTES: Record<(typeof PAGE_NOTES)[number], string> = {
  compliance:
    'Records that are less than {minCompleteness}% complete, or have a blocking finding, do not follow their template.',
  sla: 'Open decision pull requests against the review limits set for each organisation. Weekends do not count.',
  links:
    'How each record links to others and to the things it decides for. Problems are named: no links, not implemented, or a link that does not resolve.',
  impact:
    'How useful and influential each decision has been, compared with others of the same kind. The score is an indicator to read together with the record, not a verdict. It adds up the points of the factors shown.',
  beforeAfter:
    'This shows what changed around the decision. It does not show that the decision caused the change. A repository shared by several components or decisions covers all of them.',
};

/** The paragraphs of the Quality page and of the record page as shown: the built-in wording or the configured one, with {minCompleteness} filled in. */
export function pageNotes(
  overrides: PageNotes,
  vars: { minCompleteness: number },
): Record<(typeof PAGE_NOTES)[number], string> {
  return Object.fromEntries(
    PAGE_NOTES.map(k => [k, fill(overrides[k] ?? DEFAULT_PAGE_NOTES[k], vars)]),
  ) as Record<(typeof PAGE_NOTES)[number], string>;
}
