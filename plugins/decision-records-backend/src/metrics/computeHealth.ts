import { InputError } from '@backstage/errors';
import { fill, type TextOverrides } from './texts';
import { z } from 'zod';
import type { DecisionRecordEntity } from '@gpachnanda/plugin-decision-records-common';

/** Deductions from 100 per record (SPEC-09 §1). */
export interface HealthWeights {
  incompleteSections: number;
  staleOpen: number;
  reviewOverdue: number;
  missingOwner: number;
  brokenLink: number;
  supersededWithoutSuccessor: number;
  numberingIssue: number;
  parseError: number;
  noDecisionFor: number;
  mergedWithoutReview: number;
  publishFailed: number;
  diagramNoAlt: number;
  unknownStatusOrLifecycle: number;
}

export const DEFAULT_WEIGHTS: HealthWeights = {
  incompleteSections: 25,
  staleOpen: 15,
  reviewOverdue: 10,
  missingOwner: 10,
  brokenLink: 5,
  supersededWithoutSuccessor: 10,
  numberingIssue: 5,
  parseError: 20,
  noDecisionFor: 5,
  mergedWithoutReview: 10,
  publishFailed: 5,
  diagramNoAlt: 2,
  unknownStatusOrLifecycle: 5,
};

const STALE_PROPOSAL_DAYS = 30;
const weight = z.number().min(0).max(100);
const weightsSchema = z
  .object({
    incompleteSections: weight,
    staleOpen: weight,
    reviewOverdue: weight,
    missingOwner: weight,
    brokenLink: weight,
    supersededWithoutSuccessor: weight,
    numberingIssue: weight,
    parseError: weight,
    noDecisionFor: weight,
    mergedWithoutReview: weight,
    publishFailed: weight,
    diagramNoAlt: weight,
    unknownStatusOrLifecycle: weight,
  })
  .partial()
  .strict();

/** Reads `decisionRecords.metrics.weights`: missing keys use the defaults, every weight is 0 to 100 (MET-CFG-1). @public */
export function weightsFromConfig(raw: unknown): HealthWeights {
  const parsed = weightsSchema.safeParse(raw ?? {});
  if (!parsed.success)
    throw new InputError(
      `Invalid decisionRecords.metrics.weights: ${parsed.error.issues
        .map(i => `${i.path.join('.') || 'weights'}: ${i.message}`)
        .join('; ')}`,
    );
  return { ...DEFAULT_WEIGHTS, ...parsed.data };
}

/** One line of the "how health is scored" explanation. @public */
export interface ScoringItem {
  id: string;
  label: string;
  description: string;
  /** The most points this check can take off a record. */
  maxPoints: number;
}

/** Explains every check the score uses, with the weights in force. Same ids and order as `computeHealth`. @public */
export function describeScoring(
  w: HealthWeights,
  staleProposalDays = STALE_PROPOSAL_DAYS,
): ScoringItem[] {
  return [
    [
      'completeness',
      'Required sections are filled in',
      'Loses points in proportion to the required sections that are empty.',
      w.incompleteSections,
    ],
    [
      'stale-open',
      'Open proposals keep moving',
      `An open proposal with no commit or pull request activity for more than ${staleProposalDays} days.`,
      w.staleOpen,
    ],
    [
      'review-overdue',
      'Review date has not passed',
      'An accepted record whose review-by date is in the past.',
      w.reviewOverdue,
    ],
    [
      'missing-owner',
      'Has an owner',
      'The record names no owner, or the owner does not resolve.',
      w.missingOwner,
    ],
    [
      'broken-links',
      'Links resolve',
      'Points per broken link, up to 15.',
      Math.min(15, w.brokenLink * 3),
    ],
    [
      'superseded-without-successor',
      'Superseded records name a successor',
      'A superseded record that nothing supersedes it with.',
      w.supersededWithoutSuccessor,
    ],
    [
      'numbering',
      'Numbering is unique',
      'The record number is missing or used twice.',
      w.numberingIssue,
    ],
    [
      'parse-error',
      'File parses cleanly',
      'The front matter is invalid, the file is too large, or no template matched.',
      w.parseError,
    ],
    [
      'no-decision-for',
      'ADR is linked to what it decides',
      'An ADR that names no component, system or API.',
      w.noDecisionFor,
    ],
    [
      'merged-without-review',
      'Merged with a review',
      'The latest merged pull request had no approvals.',
      w.mergedWithoutReview,
    ],
    [
      'publish-failed',
      'Published copy is current',
      'Publishing failed or the published copy drifted.',
      w.publishFailed,
    ],
    [
      'diagram-alt',
      'Diagrams have alt text',
      'Points per diagram without alt text, up to 6.',
      Math.min(6, w.diagramNoAlt * 3),
    ],
    [
      'unknown-status',
      'Status is in its lifecycle',
      'The status or lifecycle is not defined.',
      w.unknownStatusOrLifecycle,
    ],
  ].map(([id, label, description, maxPoints]) => ({
    id: id as string,
    label: label as string,
    description: description as string,
    maxPoints: maxPoints as number,
  }));
}

export interface HealthCheck {
  id: string;
  label: string;
  passed: boolean;
  deduction: number;
  detail: string;
}

export interface Health {
  score: number;
  checks: HealthCheck[];
}

const DAY_MS = 86_400_000;

function latest(dates: Array<string | undefined>): number | undefined {
  const times = dates
    .filter((d): d is string => !!d)
    .map(d => Date.parse(d))
    .filter(t => !Number.isNaN(t));
  return times.length ? Math.max(...times) : undefined;
}

/** Most recent sign of life on a record: a commit, a PR opening or merging, or its own date. */
function lastActivityMs(r: DecisionRecordEntity): number | undefined {
  const a = r.spec.activity;
  return latest([
    a?.lastCommitAt,
    ...(a?.prs ?? []).flatMap(p => [p.openedAt, p.mergedAt]),
    r.spec.date,
  ]);
}

/** The names of the checks, for the wording settings (MET-TXT-1). */
export const HEALTH_CHECK_IDS = [
  'completeness',
  'stale-open',
  'review-overdue',
  'missing-owner',
  'broken-links',
  'superseded-without-successor',
  'numbering',
  'parse-error',
  'no-decision-for',
  'merged-without-review',
  'publish-failed',
  'diagram-alt',
  'unknown-status',
] as const;

type Spec = DecisionRecordEntity['spec'];

/** An accepted record whose review date has passed. */
const isReviewOverdue = (s: Spec, now: Date) =>
  s.statusCategory === 'accepted' &&
  !!s.reviewBy &&
  Date.parse(s.reviewBy) < now.getTime();

/** No owner, or the placeholder owner that an unresolved one gets. */
const hasNoOwner = (s: Spec) => !s.owner || s.owner === 'group:default/unknown';

/** The most recently merged pull request that touched the record, if any. */
const latestMergedPr = (s: Spec) =>
  (s.activity?.prs ?? [])
    .filter(p => p.state === 'merged' && p.mergedAt)
    .sort((a, b) => Date.parse(b.mergedAt!) - Date.parse(a.mergedAt!))[0];

/** Per-record health score with an explainable check list (SPEC-09 §2). Rules use categories, never status ids. */
export function computeHealth(
  r: DecisionRecordEntity,
  now: Date,
  weights: HealthWeights = DEFAULT_WEIGHTS,
  staleProposalDays = STALE_PROPOSAL_DAYS,
  texts: TextOverrides = {},
): Health {
  const s = r.spec;
  const codes = (s.warnings ?? []).map(w => w.code);
  const count = (...c: string[]) => codes.filter(x => c.includes(x)).length;
  const has = (...c: string[]) => count(...c) > 0;
  const checks: HealthCheck[] = [];
  // `detail` is a sentence with {placeholders}, filled from `vars`; the wording can be replaced in settings (MET-TXT-1)
  const add = (
    id: string,
    label: string,
    deduction: number,
    detail: string,
    vars: Record<string, string | number> = {},
  ) =>
    checks.push({
      id,
      label: texts[id]?.label ?? label,
      passed: deduction === 0,
      deduction,
      detail: deduction === 0 ? 'OK' : fill(texts[id]?.detail ?? detail, vars),
    });

  add(
    'completeness',
    'Required sections are filled in',
    weights.incompleteSections * (1 - s.completeness),
    '{percent}% complete',
    { percent: Math.round(s.completeness * 100) },
  );

  const last = lastActivityMs(r);
  const idleDays =
    last === undefined ? 0 : Math.floor((now.getTime() - last) / DAY_MS);
  add(
    'stale-open',
    'Open proposals keep moving',
    s.statusCategory === 'open' && idleDays > staleProposalDays
      ? weights.staleOpen
      : 0,
    'No activity for {days} days',
    { days: idleDays },
  );

  add(
    'review-overdue',
    'Review date has not passed',
    isReviewOverdue(s, now) ? weights.reviewOverdue : 0,
    'Review was due {date}',
    { date: s.reviewBy ?? '' },
  );

  add(
    'missing-owner',
    'Has an owner',
    hasNoOwner(s) ? weights.missingOwner : 0,
    'No owner resolves',
  );

  add(
    'broken-links',
    'Links resolve',
    Math.min(15, weights.brokenLink * count('BROKEN_LINK')),
    '{count} broken link(s)',
    { count: count('BROKEN_LINK') },
  );

  const orphaned =
    s.statusCategory === 'superseded' && !(s.supersededBy ?? []).length;
  add(
    'superseded-without-successor',
    'Superseded records name a successor',
    orphaned ? weights.supersededWithoutSuccessor : 0,
    'Nothing supersedes it',
  );

  add(
    'numbering',
    'Numbering is unique',
    has('DUPLICATE_NUMBER', 'NO_NUMBER') ? weights.numberingIssue : 0,
    'Duplicate or missing number',
  );
  add(
    'parse-error',
    'File parses cleanly',
    has('BAD_FRONTMATTER', 'RECORD_TOO_LARGE', 'UNKNOWN_TEMPLATE')
      ? weights.parseError
      : 0,
    'Front matter or template could not be parsed',
  );

  const unlinked = r.kind === 'ADR' && !(s.decisionFor ?? []).length;
  add(
    'no-decision-for',
    'ADR is linked to what it decides',
    unlinked ? weights.noDecisionFor : 0,
    'No component, system or API linked',
  );

  const lastMerged = latestMergedPr(s);
  add(
    'merged-without-review',
    'Merged with a review',
    lastMerged?.approvals === 0 ? weights.mergedWithoutReview : 0,
    'PR #{number} merged with no approvals',
    { number: lastMerged?.number ?? '' },
  );

  add(
    'publish-failed',
    'Published copy is current',
    has('PUBLISH_FAILED', 'RESTRICTION_CHECK_FAILED', 'DRIFT_DETECTED')
      ? weights.publishFailed
      : 0,
    'Publishing failed or drifted',
  );
  add(
    'diagram-alt',
    'Diagrams have alt text',
    Math.min(6, weights.diagramNoAlt * count('DIAGRAM_NO_ALT')),
    '{count} diagram(s) without alt text',
    { count: count('DIAGRAM_NO_ALT') },
  );
  add(
    'unknown-status',
    'Status is in its lifecycle',
    has('UNKNOWN_STATUS', 'UNKNOWN_LIFECYCLE')
      ? weights.unknownStatusOrLifecycle
      : 0,
    'Status or lifecycle is not defined',
  );

  const total = checks.reduce((sum, c) => sum + c.deduction, 0);
  return { score: Math.max(0, Math.min(100, Math.round(100 - total))), checks };
}
