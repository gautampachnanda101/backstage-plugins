import { InputError } from '@backstage/errors';
import type {
  DecisionRecordEntity,
  PullRequestSummary,
} from '@gpachnanda/plugin-decision-records-common';
import { z } from 'zod';
import type { Action, ActionCatalogue } from './actions';

type Kind = 'ADR' | 'RFC';
export type SlaStatus = 'ok' | 'at-risk' | 'breached';

const STATUSES: SlaStatus[] = ['ok', 'at-risk', 'breached'];
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const WINDOW_DAYS = 90;

interface Limits {
  firstReviewHours?: number;
  decisionDays?: number;
}

/** `decisionRecords.metrics.reviewSla` (MET-SLA-1). */
export interface SlaConfig extends Limits {
  excludeWeekends: boolean;
  byKind?: Partial<Record<Kind, Limits>>;
  byUnit?: Record<string, Limits & { byKind?: Partial<Record<Kind, Limits>> }>;
}

export const DEFAULT_SLA: SlaConfig = { excludeWeekends: true };

const BUILT_IN: Record<Kind, Required<Limits>> = {
  ADR: { firstReviewHours: 48, decisionDays: 14 },
  RFC: { firstReviewHours: 72, decisionDays: 30 },
};

const limits = z
  .object({
    firstReviewHours: z.number().positive().optional(),
    decisionDays: z.number().positive().optional(),
  })
  .strict();
const byKind = z
  .object({ ADR: limits.optional(), RFC: limits.optional() })
  .strict();
const schema = limits
  .extend({
    excludeWeekends: z.boolean().optional(),
    byKind: byKind.optional(),
    byUnit: z
      .record(z.string(), limits.extend({ byKind: byKind.optional() }))
      .optional(),
  })
  .strict();

/** Validates `decisionRecords.metrics.reviewSla`, filling in the defaults. */
export function slaFromConfig(raw: unknown): SlaConfig {
  if (raw === undefined) return DEFAULT_SLA;
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new InputError(
      `decisionRecords.metrics.reviewSla is not valid: ${parsed.error.issues[0].message}`,
    );
  }
  return { ...DEFAULT_SLA, ...parsed.data } as SlaConfig;
}

/** The limits for a kind in a unit: unit and kind, then unit, then kind, then the top level, then the built-in (MET-SLA-1). */
export function limitsFor(
  cfg: SlaConfig,
  unit: string | undefined,
  kind: Kind,
): Required<Limits> {
  const u = unit ? cfg.byUnit?.[unit] : undefined;
  const layers: Array<Limits | undefined> = [
    u?.byKind?.[kind],
    u,
    cfg.byKind?.[kind],
    cfg,
    BUILT_IN[kind],
  ];
  const pick = (key: keyof Limits) =>
    layers.find(l => l?.[key] !== undefined)![key]!;
  return {
    firstReviewHours: pick('firstReviewHours'),
    decisionDays: pick('decisionDays'),
  };
}

/** Hours between two instants, optionally leaving out Saturdays and Sundays (UTC) (MET-SLA-1). */
/** A wait a person can read: hours up to two days, then days, then years with one decimal. */
export function readableHours(hours: number): string {
  if (hours < 48) return `${hours} hours`;
  const days = hours / 24;
  if (days < 365) return `${Math.round(days * 10) / 10} days`;
  return `${(days / 365).toFixed(1)} years`;
}

export function elapsedHours(
  from: string,
  to: Date,
  excludeWeekends: boolean,
): number {
  const start = Date.parse(from);
  const end = to.getTime();
  if (!excludeWeekends) return Math.max(0, (end - start) / HOUR_MS);
  let ms = 0;
  for (
    let day = Math.floor(start / DAY_MS) * DAY_MS;
    day < end;
    day += DAY_MS
  ) {
    const weekday = new Date(day).getUTCDay();
    if (weekday === 0 || weekday === 6) continue;
    ms += Math.max(0, Math.min(end, day + DAY_MS) - Math.max(start, day));
  }
  return ms / HOUR_MS;
}

/** `ok` below 75% of the limit, `at-risk` up to the limit, `breached` beyond it (MET-SLA-2). */
export function slaStatus(elapsed: number, limit: number): SlaStatus {
  if (elapsed > limit) return 'breached';
  return elapsed >= limit * 0.75 ? 'at-risk' : 'ok';
}

export interface SlaItem {
  record: string;
  repo?: string;
  number: number;
  url: string;
  title: string;
  openedAt: string;
  elapsedHours: number;
  limitHours: number;
  status: SlaStatus;
  action?: Action;
}

export interface SlaReport {
  summary: {
    counts: Record<SlaStatus, number>;
    compliance: number | null;
  };
  items: SlaItem[];
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const nameOf = (ref: string) => ref.slice(ref.lastIndexOf('/') + 1);

/**
 * How long open decision pull requests have waited, against the limits (MET-SLA-2, MET-SLA-3). The caller filters
 * the records by organisation unit.
 */
export function slaReport(
  records: DecisionRecordEntity[],
  cfg: SlaConfig,
  actions: ActionCatalogue,
  now: Date,
  opts: { repo?: string; status?: string },
): SlaReport {
  if (opts.status && !STATUSES.includes(opts.status as SlaStatus)) {
    throw new InputError(`status must be one of ${STATUSES.join(', ')}`);
  }
  const counts: Record<SlaStatus, number> = {
    ok: 0,
    'at-risk': 0,
    breached: 0,
  };
  const items: SlaItem[] = [];
  const seen = new Set<string>();
  let decided = 0;
  let inTime = 0;
  const since = now.getTime() - WINDOW_DAYS * DAY_MS;
  for (const r of records) {
    const repo = r.metadata.annotations?.['decisions.backstage.io/repo'];
    if (opts.repo && repo !== opts.repo) continue;
    const unit = r.spec.org ? nameOf(r.spec.org) : undefined;
    const lim = limitsFor(cfg, unit, r.kind);
    for (const p of r.spec.activity?.prs ?? []) {
      if (seen.has(p.url)) continue;
      seen.add(p.url);
      const wait = (to: Date) =>
        elapsedHours(p.openedAt, to, cfg.excludeWeekends);
      if (Date.parse(p.openedAt) >= since) {
        const tally = firstReviewOutcome(p, lim.firstReviewHours, wait, now);
        if (tally !== undefined) {
          decided += 1;
          if (tally) inTime += 1;
        }
      }
      if (p.state !== 'open') continue;
      const limitHours = p.firstReviewAt
        ? lim.decisionDays * 24
        : lim.firstReviewHours;
      const elapsed = round1(wait(now));
      const status = slaStatus(elapsed, limitHours);
      counts[status] += 1;
      if (opts.status && opts.status !== status) continue;
      items.push({
        record: `${r.kind.toLowerCase()}:default/${r.metadata.name}`,
        ...(repo ? { repo } : {}),
        number: p.number,
        url: p.url,
        title: p.title,
        openedAt: p.openedAt,
        elapsedHours: elapsed,
        limitHours,
        status,
        ...(status === 'ok'
          ? {}
          : {
              action: actions.action(
                status === 'breached' ? 'SLA_BREACHED' : 'SLA_AT_RISK',
                readableHours(elapsed),
                p.url,
              ),
            }),
      });
    }
  }
  return {
    summary: {
      counts,
      compliance: decided ? Math.round((inTime / decided) * 100) : null,
    },
    items: items.sort(
      (a, b) => b.elapsedHours - a.elapsedHours || a.url.localeCompare(b.url),
    ),
  };
}

/** True when the first review came in time, false when it was late or never came, undefined while it can still be in time. */
function firstReviewOutcome(
  p: PullRequestSummary,
  limitHours: number,
  wait: (to: Date) => number,
  now: Date,
): boolean | undefined {
  if (p.firstReviewAt) return wait(new Date(p.firstReviewAt)) <= limitHours;
  return wait(now) > limitHours ? false : undefined;
}
