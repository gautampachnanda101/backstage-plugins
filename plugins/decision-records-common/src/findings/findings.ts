import { z } from 'zod';

/** What a finding code means, in words for the people who read the interface. @public */
export interface FindingDefinition {
  code: string;
  label: string;
  explanation: string;
  fix: string;
}

/** The text shown for a finding. @public */
export type FindingText = Omit<FindingDefinition, 'code'>;

/** Built-in descriptions of the parser's warning codes; configuration may change any of them. @public */
export const DEFAULT_FINDINGS: Readonly<Record<string, FindingText>> = {
  MISSING_REQUIRED_SECTION: {
    label: 'Missing section',
    explanation:
      'The record is missing a section its template requires, or the section is too short to count.',
    fix: 'Add the section and describe it in a sentence or more.',
  },
  NO_STATUS: {
    label: 'No status',
    explanation:
      'The record does not say whether it is proposed, accepted or something else, so it is shown with the first status of its lifecycle.',
    fix: 'Add a status to the frontmatter or a "Status" section.',
  },
  NO_NUMBER: {
    label: 'No number',
    explanation:
      'No record number was found in the file name, title or frontmatter, so it cannot be referred to by number.',
    fix: 'Put the number in the file name, following the naming convention of its template.',
  },
  NAME_MISMATCH: {
    label: 'File name does not follow the convention',
    explanation:
      'The file name does not follow the naming pattern of the template the record uses, so tools may not find its number.',
    fix: 'Rename the file to follow the pattern named in the message.',
  },
  UNKNOWN_TYPE: {
    label: 'Unknown type',
    explanation:
      'The type written in the record is not one of the types configured for its kind.',
    fix: 'Use one of the types named in the message, or ask an administrator to add the type.',
  },
  NO_TITLE: {
    label: 'No title',
    explanation:
      'The record has neither a title in its frontmatter nor a top-level heading.',
    fix: 'Start the record with a heading.',
  },
  UNKNOWN_STATUS: {
    label: 'Unrecognised status',
    explanation:
      'The status written in the record is not one of the statuses in its lifecycle.',
    fix: 'Use one of the lifecycle statuses, or add the word to the lifecycle in the configuration.',
  },
  BROKEN_LINK: {
    label: 'Broken link',
    explanation:
      'A link in the record points to another record that cannot be found.',
    fix: 'Correct the link, or restore the record it points to.',
  },
  BAD_LINK: {
    label: 'Unreadable reference',
    explanation:
      'A reference in the frontmatter, such as supersedes or relates-to, is not a valid record reference.',
    fix: 'Write the reference as a file path or a record name.',
  },
  DIAGRAM_NO_ALT: {
    label: 'Diagram without description',
    explanation:
      'A diagram has no alternative text or caption, so people using a screen reader cannot tell what it shows.',
    fix: 'Add alt text to the image, or a caption above the diagram.',
  },
  TOO_MANY_DIAGRAMS: {
    label: 'Too many diagrams',
    explanation:
      'The record has more than 50 diagrams; only the first 50 are kept.',
    fix: 'Split the record, or remove diagrams that are not needed.',
  },
  UNKNOWN_TEMPLATE: {
    label: 'Unknown template',
    explanation:
      'The record does not match any known template, so its completeness cannot be checked.',
    fix: 'Name a template in the frontmatter, or follow the layout of one.',
  },
  KIND_MISMATCH: {
    label: 'Filed under the wrong kind',
    explanation:
      'The record does not match any template of its kind, but its layout is that of a template of the other kind, so it may be an ADR filed as an RFC or the other way round.',
    fix: 'Move it to the folder of the other kind, or name a template of its own kind in the frontmatter.',
  },
  BAD_FRONTMATTER: {
    label: 'Invalid frontmatter',
    explanation:
      'The block at the top of the file between the --- lines is not valid YAML, so it was ignored.',
    fix: 'Fix the YAML syntax in the frontmatter.',
  },
  RECORD_TOO_LARGE: {
    label: 'Record too large',
    explanation: 'The file is larger than 1 MB, so it was not read.',
    fix: 'Shorten the record, or move large attachments out of it.',
  },
};

const FALLBACK: FindingText = {
  label: 'Other problem',
  explanation:
    'A problem was found in the record that this installation does not describe.',
  fix: 'Open the record and check it against its template.',
};

/** Configuration under `decisionRecords.findings`: code to the text to show. @public */
export const findingsConfigSchema = z.record(
  z.string().regex(/^[A-Z][A-Z0-9_]*$/),
  z
    .object({
      label: z.string().min(1).max(80).optional(),
      explanation: z.string().min(1).max(500).optional(),
      fix: z.string().min(1).max(500).optional(),
    })
    .strict(),
);

/** The finding descriptions in force: the defaults with the configured changes on top. @public */
export class FindingCatalogue {
  private readonly byCode = new Map<string, FindingDefinition>();

  constructor(overrides: Record<string, Partial<FindingText>> = {}) {
    const codes = new Set([
      ...Object.keys(DEFAULT_FINDINGS),
      ...Object.keys(overrides),
    ]);
    for (const code of codes) {
      this.byCode.set(code, {
        code,
        ...FALLBACK,
        ...DEFAULT_FINDINGS[code],
        ...overrides[code],
      });
    }
  }

  /** The description of a code; a code nobody described gets a generic one. */
  get(code: string): FindingDefinition {
    return this.byCode.get(code) ?? { code, ...FALLBACK };
  }

  all(): FindingDefinition[] {
    return [...this.byCode.values()];
  }

  /** The text for a code nobody described. */
  fallback(): FindingText {
    return FALLBACK;
  }
}
