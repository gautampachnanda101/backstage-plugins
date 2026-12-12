import { categoryLabel } from './statusLabel';

/** One thing a reader can filter by. `field` is the field of the search document (SPEC-07 §1). */
export type Facet =
  | { field: string; label: string; type: 'values'; options: Option[] }
  | { field: string; label: string; type: 'flag'; chip?: string }
  | { field: string; label: string; type: 'text' };

interface Option {
  value: string;
  label: string;
}

const CATEGORIES = ['open', 'accepted', 'rejected', 'retired', 'superseded'];
const options = (values: string[], label: (v: string) => string): Option[] =>
  values.map(value => ({ value, label: label(value) }));
const same = (v: string) => v;

/**
 * The facets, in the ten groups of the mockup (SRCH-FE-3). Statuses are the five fixed categories, because
 * lifecycles are data and their own statuses all map onto these (ADR018).
 */
export const FACET_GROUPS: Array<{ title: string; facets: Facet[] }> = [
  {
    title: 'Kind and status',
    facets: [
      {
        field: 'kind',
        label: 'Kind',
        type: 'values',
        options: options(['ADR', 'RFC'], same),
      },
      {
        field: 'statusCategory',
        label: 'Status',
        type: 'values',
        options: options(CATEGORIES, categoryLabel),
      },
    ],
  },
  {
    title: 'Organisation and owner',
    facets: [
      { field: 'org', label: 'Organisation', type: 'text' },
      { field: 'owner', label: 'Owner', type: 'text' },
    ],
  },
  {
    title: 'Template and tags',
    facets: [
      { field: 'template', label: 'Template', type: 'text' },
      { field: 'tags', label: 'Tag', type: 'text' },
    ],
  },
  {
    title: 'Linked to',
    facets: [
      {
        field: 'linkedKinds',
        label: 'Kind of what it is about',
        type: 'values',
        options: options(
          ['component', 'system', 'api', 'resource', 'domain'],
          v => v.charAt(0).toUpperCase() + v.slice(1),
        ),
      },
    ],
  },
  {
    title: 'Source',
    facets: [
      {
        field: 'placement',
        label: 'Where it lives',
        type: 'values',
        options: [
          { value: 'central', label: 'Central repository' },
          { value: 'service', label: 'With the service' },
        ],
      },
      {
        field: 'scm',
        label: 'Source control',
        type: 'values',
        options: [
          { value: 'github', label: 'GitHub' },
          { value: 'gitlab', label: 'GitLab' },
          { value: 'bitbucketCloud', label: 'Bitbucket' },
          { value: 'azure', label: 'Azure DevOps' },
        ],
      },
      { field: 'repo', label: 'Repository', type: 'text' },
    ],
  },
  {
    title: 'Dates',
    facets: [
      {
        field: 'updatedBand',
        label: 'Last updated',
        type: 'values',
        options: [
          { value: 'last-30-days', label: 'In the last 30 days' },
          { value: 'last-90-days', label: 'In the last 90 days' },
          { value: 'older', label: 'Longer ago' },
        ],
      },
      { field: 'reviewOverdue', label: 'Review is overdue', type: 'flag' },
    ],
  },
  {
    title: 'Git activity',
    facets: [
      { field: 'openPr', label: 'Has an open pull request', type: 'flag' },
      { field: 'noReview', label: 'Merged without a review', type: 'flag' },
      {
        field: 'discussionBand',
        label: 'Discussion',
        type: 'values',
        options: [
          { value: 'none', label: 'None' },
          { value: 'some', label: 'Some (1 to 5 comments)' },
          { value: 'busy', label: 'Busy (more than 5)' },
        ],
      },
    ],
  },
  {
    title: 'Health',
    facets: [
      {
        field: 'healthBand',
        label: 'Health',
        type: 'values',
        options: [
          { value: 'low', label: 'Low (under 50)' },
          { value: 'medium', label: 'Medium (50 to 79)' },
          { value: 'high', label: 'High (80 and over)' },
        ],
      },
    ],
  },
  {
    title: 'Diagrams',
    facets: [
      { field: 'hasDiagrams', label: 'Has diagrams', type: 'flag' },
      { field: 'diagramTypes', label: 'Diagram type', type: 'text' },
    ],
  },
  {
    title: 'Publishing',
    facets: [
      {
        field: 'published',
        label: 'Published to Confluence',
        type: 'values',
        options: [
          { value: 'yes', label: 'Published' },
          { value: 'no', label: 'Not published' },
        ],
      },
    ],
  },
];

/** What a filter reads as in a chip, for a value, a flag, or a field this list does not know. */
export function chipText(field: string, value: string | boolean): string {
  for (const g of FACET_GROUPS)
    for (const f of g.facets)
      if (f.field === field) {
        if (f.type === 'flag') return f.label;
        const shown =
          f.type === 'values'
            ? f.options.find(o => o.value === value)?.label ?? String(value)
            : String(value);
        return `${f.label}: ${shown}`;
      }
  return `${field}: ${String(value)}`;
}
