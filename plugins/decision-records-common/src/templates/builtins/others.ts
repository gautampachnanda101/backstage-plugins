import type { TemplateDefinition } from '../types';
import { def, Sec } from './build';

const fm = ['status: {{status}}', 'date: {{date}}'];
const adr = { kind: 'ADR' as const };

/* Nygard: "Documenting Architecture Decisions", Michael Nygard, 2011 (cognitect.com). */
const nygard = def({
  ...adr,
  id: 'nygard',
  title: 'Nygard',
  source: 'builtin',
  statusFrom: 'section',
  description:
    'Michael Nygard\'s "Documenting Architecture Decisions" template (title, status, context, decision, consequences)',
  secs: [
    ['Status', true, '{Proposed, accepted, deprecated or superseded.}'],
    [
      'Context',
      true,
      '{The forces at play, including technological, political, social and project local.}',
    ],
    ['Decision', true, '{We will …}'],
    [
      'Consequences',
      true,
      '{What becomes easier or more difficult as a result of this change.}',
    ],
  ],
});

const yShort = [
  'In the context of',
  'facing',
  'we decided for',
  'to achieve',
  'accepting',
];
const ySkeleton = (long: boolean) =>
  `---\n${fm.join(
    '\n',
  )}\n---\n\n# {{title}}\n\nIn the context of <use case/user story>,\nfacing <concern>,\nwe decided for <option>${
    long ? '\nand neglected <other options>' : ''
  },\nto achieve <quality>,\naccepting <downside>${
    long ? ',\nbecause <additional rationale>' : ''
  }.\n`;
const yBase = {
  ...adr,
  source: 'builtin' as const,
  statusFrom: 'frontmatter' as const,
  sections: [],
};
const yStatements: TemplateDefinition[] = [
  {
    ...yBase,
    id: 'y-statement-short',
    title: 'Y-Statement (short)',
    description: 'Y-Statement, short form (Zdun et al.)',
    phrases: yShort,
    skeleton: ySkeleton(false),
  },
  {
    ...yBase,
    id: 'y-statement-long',
    title: 'Y-Statement (long)',
    description: 'Y-Statement, long form with "because" (Zdun et al.)',
    phrases: [...yShort, 'because'],
    skeleton: ySkeleton(true),
  },
];

const iso = def({
  ...adr,
  id: 'iso-42010',
  title: 'ISO/IEC/IEEE 42010',
  source: 'builtin',
  statusFrom: 'frontmatter',
  description:
    'Architecture decision record items suggested by ISO/IEC/IEEE 42010:2011 Annex A',
  fm,
  secs: [
    ['Concerns', true, '{The architecture concerns this decision addresses.}'],
    ['Owning stakeholder', false, '{Who owns the decision.}'],
    ['Options', true, '{The options considered.}'],
    ['Decision', true, '{The decision taken.}'],
    ['Rationale', true, '{Why this option.}'],
    ['Forces', false, '{Forces acting on the decision.}'],
    ['Constraints', false, '{Constraints that apply.}'],
    ['Assumptions', false, '{Assumptions made.}'],
    ['Consequences', false, '{Consequences of the decision.}'],
  ],
});

const ext = { ...adr, source: 'extended' as const };
const extended: TemplateDefinition[] = [
  def({
    ...ext,
    id: 'tyree-akerman',
    title: 'Tyree–Akerman',
    statusFrom: 'either',
    fm,
    description:
      'Tyree and Akerman, "Architecture Decisions: Demystifying Architecture" (IEEE Software 2005)',
    secs: (
      [
        ['Issue', true],
        ['Decision', true],
        ['Status', true],
        ['Group', false],
        ['Assumptions', false],
        ['Constraints', false],
        ['Positions', true],
        ['Argument', true],
        ['Implications', false],
        ['Related decisions', false],
        ['Related requirements', false],
        ['Related artifacts', false],
        ['Related principles', false],
        ['Notes', false],
      ] as Array<[string, boolean]>
    ).map(([h, r]) => [h, r, `{${h}}`] as Sec),
  }),
  def({
    ...ext,
    id: 'merson',
    title: 'Merson',
    statusFrom: 'section',
    description:
      "Philippe Merson's ADR template (status, context, decision, rationale, consequences)",
    secs: [
      ['Status', true, '{Status}'],
      ['Context', true, '{Context}'],
      ['Decision', true, '{Decision}'],
      ['Rationale', true, '{Rationale}'],
      ['Consequences', true, '{Consequences}'],
    ],
  }),
  def({
    ...ext,
    id: 'alexandrian',
    title: 'Alexandrian',
    statusFrom: 'frontmatter',
    fm,
    description:
      'Alexandrian pattern form (prologue, discussion, solution, consequences)',
    secs: [
      ['Prologue', false, '{Summary}'],
      ['Discussion', true, '{Context and forces}'],
      ['Solution', true, '{The decision}'],
      ['Consequences', true, '{Resulting context}'],
    ],
  }),
  def({
    ...ext,
    id: 'business-case',
    title: 'Business case',
    statusFrom: 'section',
    description:
      'Business case template (evaluation criteria, candidates, analysis, recommendation)',
    secs: [
      ['Status', true, '{Status}'],
      ['Evaluation criteria', false, '{Criteria}'],
      ['Candidates', true, '{Candidates}'],
      ['Research', false, '{Research}'],
      ['Analysis', true, '{Analysis}'],
      ['Recommendation', true, '{Recommendation}', ['Decision']],
    ],
  }),
  def({
    ...ext,
    id: 'planguage',
    title: 'Planguage',
    statusFrom: 'section',
    description: 'Planguage requirement-style template (Tom Gilb)',
    secs: (
      [
        ['Tag', false],
        ['Gist', true],
        ['Requirement', true],
        ['Rationale', true],
        ['Priority', false],
        ['Stakeholders', false],
        ['Status', true],
        ['Owner', false],
        ['Author', false],
        ['Revision', false],
        ['Date', false],
        ['Assumptions', false],
        ['Risks', false],
        ['Defined', false],
      ] as Array<[string, boolean]>
    ).map(([h, r]) => [h, r, `{${h}}`] as Sec),
  }),
];

export const otherAdrTemplates: TemplateDefinition[] = [
  nygard,
  ...yStatements,
  iso,
  ...extended,
];
