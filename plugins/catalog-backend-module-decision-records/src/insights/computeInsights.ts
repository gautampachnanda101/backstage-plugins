import type {
  RepositoryInsights,
  WeeklyPullRequests,
} from '@gpachnanda/plugin-decision-records-common';
import type { RepositorySnapshot } from '@gpachnanda/plugin-decision-records-node';

/** What the provider read, plus the clock and whether the catalog names an owner. */
export type RepoSnapshot = RepositorySnapshot & {
  now: Date;
  hasCatalogOwner: boolean;
};

/** The thresholds, from `techInsights.repositoryInsights` (MET-REP-8). */
export interface InsightOptions {
  windowDays: number;
  staleBranchDays: number;
  hotspotCount: number;
}

const DAY = 86_400_000;
const HOUR = 3_600_000;
const CI_DAYS = 30;
const MAX_PATH = 300;

const round1 = (n: number) => Math.round(n * 10) / 10;

function median(xs: number[]): number | undefined {
  if (!xs.length) return undefined;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return round1(s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2);
}

const mean = (xs: number[]) =>
  xs.length ? round1(xs.reduce((a, b) => a + b, 0) / xs.length) : undefined;

/** Drops the keys whose value is undefined, so a fact that cannot be read is absent and never zero (MET-REP-11). */
function defined<T extends Record<string, unknown>>(o: T): T {
  return Object.fromEntries(
    Object.entries(o).filter(([, v]) => v !== undefined),
  ) as T;
}

// eslint-disable-next-line no-control-regex
const UNSAFE = /[\u0000-\u001f\u007f<>]/g;
const cleanPath = (p: string) => p.replace(UNSAFE, '').slice(0, MAX_PATH);

const WEEK = 7 * DAY;
/** Midnight UTC on the Monday of the week that holds the moment. */
const mondayOf = (ms: number) => {
  const d = new Date(ms);
  return (
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) -
    ((d.getUTCDay() + 6) % 7) * DAY
  );
};

const hoursBetween = (from: string, to: string) =>
  (Date.parse(to) - Date.parse(from)) / HOUR;

/** Pull requests merged in each week of the window, oldest first (MET-REP-12). */
function weeklySeries(
  pulls: RepoSnapshot['pulls'],
  now: number,
  windowDays: number,
): WeeklyPullRequests[] {
  const out: WeeklyPullRequests[] = [];
  for (
    let from = mondayOf(now - windowDays * DAY);
    from <= mondayOf(now);
    from += WEEK
  ) {
    const merged = pulls.filter(
      p =>
        p.mergedAt &&
        Date.parse(p.mergedAt) >= from &&
        Date.parse(p.mergedAt) < from + WEEK,
    );
    out.push(
      defined({
        week: new Date(from).toISOString().slice(0, 10),
        merged: merged.length,
        medianHoursToMerge: median(
          merged.map(p => hoursBetween(p.openedAt, p.mergedAt!)),
        ),
      }),
    );
  }
  return out;
}

/** The repository facts of MET-REP-3 to MET-REP-7, as numbers and paths only (MET-REP-11). */
export function computeInsights(
  s: RepoSnapshot,
  o: InsightOptions,
): RepositoryInsights {
  const now = s.now.getTime();
  const since = (days: number) => now - days * DAY;
  const weeks = o.windowDays / 7;

  // pull requests
  const open = s.pulls.filter(p => p.state === 'open');
  const inWindow = s.pulls.filter(
    p => Date.parse(p.openedAt) >= since(o.windowDays),
  );
  const merged = s.pulls.filter(
    p => p.mergedAt && Date.parse(p.mergedAt) >= since(o.windowDays),
  );
  const oldest = open.length
    ? Math.floor(Math.max(...open.map(p => now - Date.parse(p.openedAt))) / DAY)
    : undefined;
  const pullRequests = defined({
    openPullRequests: open.length,
    oldestOpenPullRequestDays: oldest,
    medianHoursToFirstReview: median(
      inWindow
        .filter(p => p.firstReviewAt)
        .map(p => hoursBetween(p.openedAt, p.firstReviewAt!)),
    ),
    medianReviewHours: median(
      inWindow
        .filter(p => p.firstReviewAt && p.approvedAt)
        .map(p => hoursBetween(p.firstReviewAt!, p.approvedAt!)),
    ),
    medianHoursToMerge: median(
      merged.map(p => hoursBetween(p.openedAt, p.mergedAt!)),
    ),
    mergedPerWeek: round1(merged.length / weeks),
    weekly: weeklySeries(s.pulls, now, o.windowDays),
    mergedWithoutReviewPercent: merged.length
      ? Math.round(
          (merged.filter(p => !p.firstReviewAt).length / merged.length) * 100,
        )
      : undefined,
  });

  // CI
  const runs = s.workflowRuns.filter(
    r =>
      r.branch === s.defaultBranch && Date.parse(r.startedAt) >= since(CI_DAYS),
  );
  const decided = runs.filter(
    r => r.conclusion === 'success' || r.conclusion === 'failure',
  );
  const latest = [...decided].sort(
    (a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt),
  )[0];
  const tests = s.checkRuns.filter(c => /test/i.test(c.name));
  const ci = runs.length
    ? defined({
        defaultBranchCiPassing: latest
          ? latest.conclusion === 'success'
          : undefined,
        ciPassRatePercent: decided.length
          ? Math.round(
              (decided.filter(r => r.conclusion === 'success').length /
                decided.length) *
                100,
            )
          : undefined,
        meanCiMinutes: mean(
          runs
            .filter(r => r.completedAt)
            .map(
              r =>
                (Date.parse(r.completedAt!) - Date.parse(r.startedAt)) / 60_000,
            ),
        ),
        ciRerunPercent: Math.round(
          (runs.filter(r => r.attempt > 1).length / runs.length) * 100,
        ),
        testsPassing: tests.length
          ? tests.every(c => c.conclusion === 'success')
          : undefined,
      })
    : undefined;

  // branches and changes
  const commits = s.commits.filter(
    c => Date.parse(c.at) >= since(o.windowDays),
  );
  const others = s.branches.filter(b => b.name !== s.defaultBranch);
  const release = s.releases.length
    ? Math.max(...s.releases.map(r => Date.parse(r.publishedAt)))
    : undefined;
  const branches = defined({
    staleBranchCount: others.filter(
      b => Date.parse(b.lastCommitAt) < since(o.staleBranchDays),
    ).length,
    unmergedBranchCount: others.filter(b => b.aheadBy > 0).length,
    commitsPerWeek: round1(commits.length / weeks),
    changedFilesPerWeek: round1(
      commits.reduce((n, c) => n + (c.files?.length ?? 0), 0) / weeks,
    ),
    daysSinceLastRelease:
      release === undefined ? undefined : Math.floor((now - release) / DAY),
  });

  // ownership
  const byAuthor = new Map<string, number>();
  for (const c of commits)
    byAuthor.set(c.author, (byAuthor.get(c.author) ?? 0) + 1);
  const counts = [...byAuthor.values()].sort((a, b) => b - a);
  let busFactor: number | undefined;
  if (counts.length) {
    let sum = 0;
    busFactor = counts.findIndex(n => (sum += n) * 2 >= commits.length) + 1;
  }
  const ownership = defined({
    topAuthorSharePercent: counts.length
      ? Math.round((counts[0] / commits.length) * 100)
      : undefined,
    activeAuthors: byAuthor.size,
    busFactor,
    hasCatalogOwner: s.hasCatalogOwner,
  });

  // hotspots: changes times size, size being the proxy for complexity (MET-REP-7)
  const changes = new Map<string, number>();
  for (const c of commits) {
    for (const f of c.files ?? []) changes.set(f, (changes.get(f) ?? 0) + 1);
  }
  const hotspots = [...changes]
    .filter(([path]) => s.fileSizes[path] !== undefined)
    .map(([path, n]) => ({ path, changes: n, bytes: s.fileSizes[path] }))
    .sort(
      (a, b) =>
        b.changes * b.bytes - a.changes * a.bytes ||
        a.path.localeCompare(b.path),
    )
    .slice(0, o.hotspotCount)
    .map(h => ({ ...h, path: cleanPath(h.path) }));

  return defined({
    collectedAt: s.now.toISOString(),
    headSha: s.headSha,
    windowDays: o.windowDays,
    pullRequests,
    ci,
    branches,
    ownership,
    hotspots: hotspots.length ? hotspots : undefined,
  });
}
