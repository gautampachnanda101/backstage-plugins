import type { Lifecycle } from './types';

/**
 * Built-in lifecycles. This file is the ONLY place that contains status names (COM-LIFE-8).
 * They are data and can be overridden or extended through configuration (ADR018).
 * @public
 */
export const BUILTIN_LIFECYCLES: ReadonlyArray<Lifecycle> = [
  {
    id: 'adr-default',
    kind: 'ADR',
    title: 'ADR (default)',
    initial: 'proposed',
    statuses: [
      {
        id: 'proposed',
        label: 'Proposed',
        category: 'open',
        synonyms: ['draft', 'open', 'in review', 'under review'],
      },
      {
        id: 'accepted',
        label: 'Accepted',
        category: 'accepted',
        synonyms: ['approved', 'adopted', 'decided'],
      },
      {
        id: 'rejected',
        label: 'Rejected',
        category: 'rejected',
        synonyms: ['declined'],
      },
      {
        id: 'deprecated',
        label: 'Deprecated',
        category: 'retired',
        synonyms: ['obsolete'],
      },
      {
        id: 'superseded',
        label: 'Superseded',
        category: 'superseded',
        synonyms: ['replaced'],
      },
    ],
  },
  {
    id: 'rfc-default',
    kind: 'RFC',
    title: 'RFC (default)',
    initial: 'draft',
    statuses: [
      { id: 'draft', label: 'Draft', category: 'open', synonyms: ['wip'] },
      {
        id: 'review',
        label: 'In review',
        category: 'open',
        synonyms: ['in review', 'open', 'proposed', 'discussion'],
      },
      {
        id: 'fcp',
        label: 'Final comment period',
        category: 'open',
        synonyms: ['final comment period'],
      },
      {
        id: 'accepted',
        label: 'Accepted',
        category: 'accepted',
        synonyms: ['approved', 'merged'],
      },
      {
        id: 'rejected',
        label: 'Rejected',
        category: 'rejected',
        synonyms: ['declined', 'postponed'],
      },
      {
        id: 'withdrawn',
        label: 'Withdrawn',
        category: 'rejected',
        synonyms: ['abandoned', 'closed'],
      },
      {
        id: 'implemented',
        label: 'Implemented',
        category: 'retired',
        synonyms: ['done', 'shipped'],
      },
    ],
  },
];
