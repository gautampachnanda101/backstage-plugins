import { def, Sec } from './build';

const fm = ['status: {{status}}', 'date: {{date}}'];
const rfc = {
  kind: 'RFC' as const,
  source: 'builtin' as const,
  statusFrom: 'frontmatter' as const,
  fm,
};

/* Structure follows the Rust RFC template (https://github.com/rust-lang/rfcs/blob/master/0000-template.md). */
const rust: Sec[] = [
  ['Summary', true, '{One paragraph explanation of the feature.}'],
  [
    'Motivation',
    true,
    '{Why are we doing this? What use cases does it support?}',
  ],
  [
    'Guide-level explanation',
    true,
    '{Explain the proposal as if it was already included and you were teaching it to another developer.}',
  ],
  [
    'Reference-level explanation',
    false,
    '{The technical details of the design.}',
  ],
  ['Drawbacks', true, '{Why should we not do this?}'],
  [
    'Rationale and alternatives',
    true,
    '{Why is this design the best in the space of possible designs?}',
  ],
  ['Prior art', false, '{Discuss prior art, both the good and the bad.}'],
  ['Unresolved questions', false, '{What parts of the design are still TBD?}'],
  ['Future possibilities', false, '{Natural extensions of this proposal.}'],
];
const design: Sec[] = [
  ['Goals', true, '{What this design must achieve.}'],
  ['Non-goals', false, '{What it deliberately does not.}'],
  ['Design', true, '{The proposed design.}'],
  ['Alternatives considered', true, '{Other approaches and why not.}'],
  ['Security and privacy', false, '{Implications.}'],
  ['Rollout', false, '{How it will be rolled out.}'],
];

/* The layout rust-lang/rfcs used until 2018 (Summary, Motivation, Detailed design, Drawbacks, Alternatives, Unresolved questions). */
const rustLegacy: Sec[] = [
  ['Summary', true, '{One paragraph explanation of the feature.}'],
  [
    'Motivation',
    true,
    '{Why are we doing this? What use cases does it support?}',
  ],
  ['Detailed design', true, '{The technical details of the design.}'],
  ['Drawbacks', true, '{Why should we not do this?}'],
  ['Alternatives', true, '{What other designs have been considered?}'],
  ['Unresolved questions', false, '{What parts of the design are still TBD?}'],
];
/* A free-form proposal: the shared shape of Kotlin KEEPs and similar documents, which have no official template. */
const proposal: Sec[] = [
  [
    'Summary',
    true,
    '{What is proposed, in a paragraph.}',
    ['Abstract', 'Synopsis', 'Introduction', 'Overview'],
  ],
  [
    'Motivation',
    true,
    '{Why is this needed?}',
    [
      'Background',
      'Problem',
      'Use cases',
      'Use cases / motivation',
      'Motivation / use cases',
    ],
  ],
  [
    'Proposal',
    true,
    '{The proposed change.}',
    [
      'The proposal',
      'Proposed solution',
      'Description',
      'Design',
      'Technical details',
    ],
  ],
  [
    'Alternatives',
    false,
    '{Other approaches and why not.}',
    ['Alternatives considered', 'Discarded ideas'],
  ],
  [
    'Open questions',
    false,
    '{What is still undecided?}',
    ['Unresolved questions'],
  ],
];

export const rfcTemplates = [
  def({
    ...rfc,
    id: 'rfc-rust',
    title: 'RFC (Rust-style)',
    description: 'RFC template modelled on the Rust RFC process',
    secs: rust,
  }),
  def({
    ...rfc,
    id: 'rfc-design-doc',
    title: 'RFC (design doc)',
    description:
      'Generic design document with goals, non-goals and alternatives',
    secs: design,
  }),
  def({
    ...rfc,
    id: 'rfc-rust-legacy',
    title: 'RFC (Rust-style, before 2018)',
    description:
      'The Rust RFC layout used before 2018, with a Detailed design section',
    secs: rustLegacy,
  }),
  def({
    ...rfc,
    id: 'rfc-proposal',
    title: 'RFC (proposal)',
    description: 'A free-form proposal with a summary, motivation and proposal',
    secs: proposal,
  }),
];
