import type { WeeklyPullRequests } from '@gpachnanda/plugin-decision-records-common';

/** Most weeks taken from each side of the decision, and fewest needed on each side (MET-BA-1). */
const MOST_WEEKS = 8;
const FEWEST_WEEKS = 3;

/** One side of the comparison: the mean merged a week and the median hours to merge, or undefined when not worked out. */
export interface Side {
  merged?: number;
  hours?: number;
}

export type Comparison =
  | { enough: false; before: number; after: number; sentence: string }
  | {
      enough: true;
      weeks: number;
      before: Side;
      after: Side;
      sentence: string;
    };

const DAY = 86_400_000;

/** The Monday, as YYYY-MM-DD, of the week (Monday to Sunday, UTC) that holds a date. */
export function mondayOf(date: Date): string {
  const back = (date.getUTCDay() + 6) % 7;
  return new Date(date.getTime() - back * DAY).toISOString().slice(0, 10);
}

const round = (n: number) => Math.round(n * 10) / 10;

function median(values: number[]): number | undefined {
  if (!values.length) return undefined;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return round(s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2);
}

function sideOf(weeks: WeeklyPullRequests[]): Side {
  const hours = median(
    weeks.flatMap(w =>
      w.medianHoursToMerge === undefined ? [] : [w.medianHoursToMerge],
    ),
  );
  return {
    merged: round(weeks.reduce((n, w) => n + w.merged, 0) / weeks.length),
    ...(hours === undefined ? {} : { hours }),
  };
}

/** "4.2 before, 6.1 after, up 45%", or "not enough data" when either side cannot be worked out (MET-BA-2). */
function describe(name: string, before?: number, after?: number): string {
  if (before === undefined || after === undefined) {
    return `${name}: not enough data.`;
  }
  const change =
    before === 0
      ? ''
      : (() => {
          const pct = Math.round(((after - before) / before) * 100);
          return pct === 0
            ? ', no change'
            : `, ${pct > 0 ? 'up' : 'down'} ${Math.abs(pct)}%`;
        })();
  return `${name}: ${before} before, ${after} after${change}.`;
}

/**
 * Compares the weeks before and after a decision from a repository's weekly series (MET-BA-1, MET-BA-2). Only complete
 * weeks count: the week of the decision and the current week are left out. Each side takes the same number of weeks,
 * the ones nearest the decision.
 */
export function compare(
  weekly: WeeklyPullRequests[] | undefined,
  decidedOn: string,
  now: Date,
): Comparison {
  const decided = Date.parse(decidedOn);
  const series = weekly ?? [];
  const pivot = Number.isNaN(decided) ? undefined : mondayOf(new Date(decided));
  const current = mondayOf(now);
  const before = pivot ? series.filter(w => w.week < pivot) : [];
  const after = pivot
    ? series.filter(w => w.week > pivot && w.week < current)
    : [];
  const weeks = Math.min(MOST_WEEKS, before.length, after.length);
  if (weeks < FEWEST_WEEKS) {
    return {
      enough: false,
      before: before.length,
      after: after.length,
      sentence: `Not enough history: ${before.length} complete weeks before the decision and ${after.length} after, and ${FEWEST_WEEKS} of each are needed.`,
    };
  }
  const b = sideOf(before.slice(-weeks));
  const a = sideOf(after.slice(0, weeks));
  return {
    enough: true,
    weeks,
    before: b,
    after: a,
    sentence: `Over ${weeks} weeks either side. ${describe(
      'Pull requests merged a week',
      b.merged,
      a.merged,
    )} ${describe('Median hours to merge', b.hours, a.hours)}`,
  };
}
