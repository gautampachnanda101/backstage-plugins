import { def, Sec } from './build';

/*
 * MADR templates are derived from Markdown Architectural Decision Records 4.0.0
 * (https://adr.github.io/madr/), released under the MIT license / CC0.
 */
const madrFm = [
  'status: {{status}}',
  'date: {{date}}',
  'decision-makers: {{owner}}',
];
const MADR_FIELDS = [
  { field: 'status', required: true },
  { field: 'date', required: false },
  { field: 'decision-makers', required: false },
  { field: 'consulted', required: false },
  { field: 'informed', required: false },
];

const FULL: Sec[] = [
  [
    'Context and Problem Statement',
    true,
    '{Describe the context and problem statement, in two to three sentences or as an illustrative story. You may articulate the problem as a question.}',
    ['Context'],
  ],
  [
    'Decision Drivers',
    false,
    '* {decision driver 1, e.g., a force or facing concern}',
  ],
  ['Considered Options', true, '* {title of option 1}\n* {title of option 2}'],
  [
    'Decision Outcome',
    true,
    'Chosen option: "{title of option 1}", because {justification}.',
  ],
  [
    'Consequences',
    false,
    '* Good, because {positive consequence}\n* Bad, because {negative consequence}',
    ['Positive Consequences', 'Negative Consequences'],
    3,
  ],
  [
    'Confirmation',
    false,
    '{Describe how the implementation of/compliance with the ADR can be confirmed.}',
    undefined,
    3,
  ],
  [
    'Pros and Cons of the Options',
    false,
    '### {title of option 1}\n\n* Good, because {argument a}\n* Bad, because {argument c}',
  ],
  [
    'More Information',
    false,
    '{Additional evidence, how the decision is revisited, links to other decisions.}',
  ],
];
const MINIMAL: Sec[] = [
  [
    'Context and Problem Statement',
    true,
    '{Describe the context and problem statement.}',
    ['Context'],
  ],
  ['Considered Options', true, '* {title of option 1}\n* {title of option 2}'],
  [
    'Decision Outcome',
    true,
    'Chosen option: "{title of option 1}", because {justification}.',
  ],
  [
    'Consequences',
    false,
    '* Good, because {positive consequence}\n* Bad, because {negative consequence}',
    undefined,
    3,
  ],
];

const base = {
  kind: 'ADR' as const,
  source: 'builtin' as const,
  statusFrom: 'frontmatter' as const,
  frontmatter: MADR_FIELDS,
};

export const madrTemplates = [
  def({
    ...base,
    id: 'madr-4-full',
    title: 'MADR 4 (full)',
    description:
      'Markdown Architectural Decision Records (MADR) 4.0.0, full, annotated',
    secs: FULL,
    fm: madrFm,
  }),
  def({
    ...base,
    id: 'madr-4-full-bare',
    title: 'MADR 4 (full, bare)',
    description:
      'Markdown Architectural Decision Records (MADR) 4.0.0, full, without guidance',
    secs: FULL,
    fm: madrFm,
    annotated: false,
    templateId: true,
  }),
  def({
    ...base,
    id: 'madr-4-minimal',
    title: 'MADR 4 (minimal)',
    description:
      'Markdown Architectural Decision Records (MADR) 4.0.0, minimal, annotated',
    secs: MINIMAL,
    fm: madrFm,
  }),
  def({
    ...base,
    id: 'madr-4-minimal-bare',
    title: 'MADR 4 (minimal, bare)',
    description:
      'Markdown Architectural Decision Records (MADR) 4.0.0, minimal, without guidance',
    secs: MINIMAL,
    fm: madrFm,
    annotated: false,
    templateId: true,
  }),
];
