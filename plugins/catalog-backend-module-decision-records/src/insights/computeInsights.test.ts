import { computeInsights, RepoSnapshot } from './computeInsights';

const NOW = new Date('2026-12-01T00:00:00Z');
const day = (n: number) =>
  new Date(NOW.getTime() - n * 86_400_000).toISOString();
const hours = (iso: string, h: number) =>
  new Date(Date.parse(iso) + h * 3_600_000).toISOString();

const opts = {
  windowDays: 90,
  staleBranchDays: 30,
  hotspotCount: 2,
};

const base: RepoSnapshot = {
  now: NOW,
  headSha: 'abc',
  defaultBranch: 'main',
  hasCatalogOwner: true,
  pulls: [],
  workflowRuns: [],
  checkRuns: [],
  branches: [],
  commits: [],
  releases: [],
  fileSizes: {},
};

describe('computeInsights pull requests', () => {
  it('T-REP-1 counts, ages and times pull requests, and flags a merge without review', () => {
    const a = day(10);
    const b = day(20);
    const c = day(5);
    const r = computeInsights(
      {
        ...base,
        pulls: [
          { number: 1, state: 'open', openedAt: day(12) },
          { number: 2, state: 'open', openedAt: day(3) },
          {
            number: 3,
            state: 'merged',
            openedAt: a,
            firstReviewAt: hours(a, 4),
            approvedAt: hours(a, 6),
            mergedAt: hours(a, 10),
          },
          {
            number: 4,
            state: 'merged',
            openedAt: b,
            firstReviewAt: hours(b, 8),
            approvedAt: hours(b, 12),
            mergedAt: hours(b, 20),
          },
          { number: 5, state: 'merged', openedAt: c, mergedAt: hours(c, 2) },
          // merged before the window: not counted
          {
            number: 6,
            state: 'merged',
            openedAt: day(200),
            mergedAt: day(190),
          },
        ],
      },
      opts,
    );
    expect(r.pullRequests).toEqual({
      openPullRequests: 2,
      oldestOpenPullRequestDays: 12,
      medianHoursToFirstReview: 6,
      medianReviewHours: 3,
      medianHoursToMerge: 10,
      mergedPerWeek: 0.2,
      mergedWithoutReviewPercent: 33,
      weekly: expect.any(Array),
    });
  });

  it('T-REP-1 leaves out a fact it cannot compute instead of reporting zero', () => {
    expect(computeInsights(base, opts).pullRequests).toEqual({
      openPullRequests: 0,
      mergedPerWeek: 0,
      weekly: expect.any(Array),
    });
  });
});

describe('computeInsights CI', () => {
  const run = (
    daysAgo: number,
    conclusion: string,
    minutes = 10,
    attempt = 1,
    branch = 'main',
  ) => ({
    branch,
    conclusion,
    attempt,
    startedAt: day(daysAgo),
    completedAt: hours(day(daysAgo), minutes / 60),
  });

  it('T-REP-2 reads the default branch result, the 30 day pass rate, run time, reruns and tests', () => {
    const r = computeInsights(
      {
        ...base,
        workflowRuns: [
          run(1, 'success', 10),
          run(2, 'failure', 20, 2),
          run(3, 'success', 6),
          run(4, 'success', 4),
          run(2, 'failure', 30, 1, 'feature'),
          run(60, 'failure'),
        ],
        checkRuns: [
          { name: 'unit tests', conclusion: 'success' },
          { name: 'lint', conclusion: 'failure' },
        ],
      },
      opts,
    );
    expect(r.ci).toEqual({
      defaultBranchCiPassing: true,
      ciPassRatePercent: 75,
      meanCiMinutes: 10,
      ciRerunPercent: 25,
      testsPassing: true,
    });
  });

  it('T-REP-2 reports a failing latest run and failing tests', () => {
    const r = computeInsights(
      {
        ...base,
        workflowRuns: [run(1, 'failure')],
        checkRuns: [{ name: 'Test suite', conclusion: 'failure' }],
      },
      opts,
    );
    expect(r.ci).toMatchObject({
      defaultBranchCiPassing: false,
      testsPassing: false,
    });
  });

  it('T-REP-2 omits CI facts without workflows', () => {
    expect(computeInsights(base, opts).ci).toBeUndefined();
  });

  it('T-REP-2 ignores cancelled and skipped runs, and omits the pass rate when none is left', () => {
    const r = computeInsights(
      { ...base, workflowRuns: [run(1, 'cancelled'), run(2, 'skipped')] },
      opts,
    );
    expect(r.ci).toEqual({ ciRerunPercent: 0, meanCiMinutes: 10 });
  });
});

describe('computeInsights branches and releases', () => {
  it('T-REP-3 counts stale and unmerged branches and weekly changes', () => {
    const commits = [0, 1, 2, 3, 4, 5, 6].map(i => ({
      author: `h${i % 2}`,
      at: day(i),
      files: ['a.ts', 'b.ts'],
    }));
    const r = computeInsights(
      {
        ...base,
        branches: [
          { name: 'main', lastCommitAt: day(0), aheadBy: 0 },
          { name: 'old', lastCommitAt: day(45), aheadBy: 3 },
          { name: 'merged-old', lastCommitAt: day(60), aheadBy: 0 },
          { name: 'fresh', lastCommitAt: day(2), aheadBy: 1 },
        ],
        commits,
        releases: [{ publishedAt: day(40) }, { publishedAt: day(9) }],
      },
      opts,
    );
    expect(r.branches).toEqual({
      staleBranchCount: 2,
      unmergedBranchCount: 2,
      commitsPerWeek: 0.5,
      changedFilesPerWeek: 1.1,
      daysSinceLastRelease: 9,
    });
  });

  it('T-REP-3 leaves out the release age when there is no release', () => {
    expect(computeInsights(base, opts).branches).toEqual({
      staleBranchCount: 0,
      unmergedBranchCount: 0,
      commitsPerWeek: 0,
      changedFilesPerWeek: 0,
    });
  });
});

describe('computeInsights ownership and hotspots', () => {
  const commit = (author: string, daysAgo: number, files: string[] = []) => ({
    author,
    at: day(daysAgo),
    files,
  });

  it('T-REP-4 computes the bus factor and the top author share from hashes alone', () => {
    const r = computeInsights(
      {
        ...base,
        hasCatalogOwner: false,
        commits: [
          commit('h1', 1),
          commit('h1', 2),
          commit('h1', 3),
          commit('h2', 4),
          commit('h3', 5),
          commit('h4', 400),
        ],
      },
      opts,
    );
    expect(r.ownership).toEqual({
      topAuthorSharePercent: 60,
      activeAuthors: 3,
      busFactor: 1,
      hasCatalogOwner: false,
    });
    expect(JSON.stringify(r)).not.toMatch(/login/i);
  });

  it('T-REP-4 needs two authors for half of the commits when they share the work', () => {
    const r = computeInsights(
      {
        ...base,
        commits: [
          commit('h1', 1),
          commit('h2', 2),
          commit('h3', 3),
          commit('h4', 4),
        ],
      },
      opts,
    );
    expect(r.ownership).toMatchObject({
      topAuthorSharePercent: 25,
      busFactor: 2,
    });
  });

  it('T-REP-4 leaves the author facts out when nobody committed in the window', () => {
    expect(computeInsights(base, opts).ownership).toEqual({
      activeAuthors: 0,
      hasCatalogOwner: true,
    });
  });

  it('T-REP-5 ranks hotspots by changes times size, limits the count, and cleans the paths', () => {
    const r = computeInsights(
      {
        ...base,
        fileSizes: { 'a.ts': 100, 'b.ts': 10, 'c<script>.ts': 1000, 'd.ts': 5 },
        commits: [
          commit('h1', 1, ['a.ts', 'b.ts']),
          commit('h1', 2, ['a.ts', 'c<script>.ts']),
          commit('h2', 3, ['a.ts', 'b.ts', 'd.ts', 'gone.ts']),
          commit('h2', 400, ['d.ts']),
        ],
      },
      opts,
    );
    expect(r.hotspots).toEqual([
      { path: 'cscript.ts', changes: 1, bytes: 1000 },
      { path: 'a.ts', changes: 3, bytes: 100 },
    ]);
  });

  it('T-REP-5 truncates a very long path and drops control characters', () => {
    const long = `${'x'.repeat(400)}\u0007.ts`;
    const r = computeInsights(
      {
        ...base,
        fileSizes: { [long]: 5 },
        commits: [{ author: 'h', at: day(1), files: [long] }],
      },
      opts,
    );
    expect(r.hotspots?.[0].path).toHaveLength(300);
    expect(r.hotspots?.[0].path).not.toContain('\u0007');
  });

  it('T-REP-5 omits hotspots when no file has a known size', () => {
    expect(computeInsights(base, opts).hotspots).toBeUndefined();
  });
});

describe('computeInsights envelope', () => {
  it('T-REP-1 stamps when, where and over how long it was collected', () => {
    const r = computeInsights(base, opts);
    expect(r).toMatchObject({
      collectedAt: NOW.toISOString(),
      headSha: 'abc',
      windowDays: 90,
    });
  });
});

describe('computeInsights gaps in the data', () => {
  it('T-REP-2 leaves out the run time when no run has finished', () => {
    const r = computeInsights(
      {
        ...base,
        workflowRuns: [
          {
            branch: 'main',
            conclusion: 'success',
            attempt: 1,
            startedAt: day(1),
          },
        ],
      },
      opts,
    );
    expect(r.ci).toEqual({
      defaultBranchCiPassing: true,
      ciPassRatePercent: 100,
      ciRerunPercent: 0,
    });
  });

  it('T-REP-3 counts a commit without a file list as no changed files', () => {
    const r = computeInsights(
      { ...base, commits: [{ author: 'h', at: day(1) }] },
      opts,
    );
    expect(r.branches).toMatchObject({
      commitsPerWeek: 0.1,
      changedFilesPerWeek: 0,
    });
  });

  it('T-REP-5 orders hotspots of equal rank by path', () => {
    const r = computeInsights(
      {
        ...base,
        fileSizes: { 'b.ts': 10, 'a.ts': 10 },
        commits: [{ author: 'h', at: day(1), files: ['b.ts', 'a.ts'] }],
      },
      opts,
    );
    expect(r.hotspots?.map(h => h.path)).toEqual(['a.ts', 'b.ts']);
  });
});

describe('computeInsights weekly series', () => {
  it('T-REP-12 has one entry per week of the window, counts merges and leaves out the median for an empty week', () => {
    // NOW is Tuesday 2026-12-01, so the current week starts on Monday 2026-11-30
    const opened = '2026-11-16T00:00:00Z';
    const r = computeInsights(
      {
        ...base,
        pulls: [
          {
            number: 1,
            state: 'merged',
            openedAt: opened,
            mergedAt: hours(opened, 10),
          },
          {
            number: 2,
            state: 'merged',
            openedAt: opened,
            mergedAt: hours(opened, 20),
          },
          {
            number: 3,
            state: 'merged',
            openedAt: opened,
            mergedAt: hours(opened, 30),
          },
          { number: 4, state: 'open', openedAt: opened },
        ],
      },
      { ...opts, windowDays: 21 },
    );
    expect(r.pullRequests.weekly).toEqual([
      { week: '2026-11-09', merged: 0 },
      { week: '2026-11-16', merged: 3, medianHoursToMerge: 20 },
      { week: '2026-11-23', merged: 0 },
      { week: '2026-11-30', merged: 0 },
    ]);
  });

  it('T-REP-12 never has more than 54 weeks, however long the window', () => {
    const r = computeInsights(base, { ...opts, windowDays: 365 });
    expect(r.pullRequests.weekly!.length).toBeLessThanOrEqual(54);
    expect(r.pullRequests.weekly!.every(w => w.merged === 0)).toBe(true);
  });
});
