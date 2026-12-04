import type { DecisionKind } from '../kinds/constants';

/**
 * The only fixed status vocabulary (ADR018). Code, metrics and UI branch on categories.
 * @public
 */
export const STATUS_CATEGORIES = [
  'open',
  'accepted',
  'rejected',
  'retired',
  'superseded',
] as const;
/** @public */
export type StatusCategory = (typeof STATUS_CATEGORIES)[number];

/** @public */
export interface LifecycleStatus {
  id: string;
  label: string;
  category: StatusCategory;
  synonyms?: string[];
  description?: string;
}

/** @public */
export interface Lifecycle {
  id: string;
  kind: DecisionKind;
  title: string;
  statuses: LifecycleStatus[];
  initial: string;
  transitions?: Record<string, string[]>;
}

/** @public */
export interface ResolvedStatus {
  id: string;
  label: string;
  category: StatusCategory;
  source: 'exact' | 'synonym' | 'initial';
  matched: boolean;
}
