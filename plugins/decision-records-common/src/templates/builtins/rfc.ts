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
];
