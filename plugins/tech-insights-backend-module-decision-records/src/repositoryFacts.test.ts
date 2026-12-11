import type { RepositoryInsights } from '@gpachnanda/plugin-decision-records-common';
import { repositoryFacts } from './repositoryFacts';

const base: RepositoryInsights = {
  collectedAt: '2026-12-01T00:00:00.000Z',
  headSha: 'h',
  windowDays: 90,
  pullRequests: { openPullRequests: 2, mergedPerWeek: 1.5 },
  branches: {
    staleBranchCount: 1,
    unmergedBranchCount: 2,
    commitsPerWeek: 3,
    changedFilesPerWeek: 5,
  },
  ownership: { activeAuthors: 2, hasCatalogOwner: true },
};

describe('repositoryFacts', () => {
  it('T-REP-7 flattens every group into one fact each and leaves out what is missing', () => {
    expect(repositoryFacts(base)).toEqual({
      openPullRequests: 2,
      mergedPerWeek: 1.5,
      staleBranchCount: 1,
      unmergedBranchCount: 2,
      commitsPerWeek: 3,
      changedFilesPerWeek: 5,
      activeAuthors: 2,
      hasCatalogOwner: true,
    });
  });

  it('T-REP-7 does not turn the weekly series into a fact', () => {
    const f = repositoryFacts({
      ...base,
      pullRequests: {
        ...base.pullRequests,
        weekly: [{ week: '2026-11-30', merged: 2 }],
      },
    });
    expect(f).not.toHaveProperty('weekly');
    expect(f.mergedPerWeek).toBe(1.5);
  });

  it('T-REP-7 carries the optional facts, the hotspot paths and the quality facts when present', () => {
    const f = repositoryFacts({
      ...base,
      pullRequests: { ...base.pullRequests, medianHoursToFirstReview: 6 },
      ci: { defaultBranchCiPassing: true, ciPassRatePercent: 90 },
      ownership: { ...base.ownership, busFactor: 2, topAuthorSharePercent: 40 },
      hotspots: [
        { path: 'a.ts', changes: 3, bytes: 10 },
        { path: 'b.ts', changes: 1, bytes: 5 },
      ],
      quality: { coveragePercent: 81, qualityGatePassing: true },
    });
    expect(f).toMatchObject({
      medianHoursToFirstReview: 6,
      defaultBranchCiPassing: true,
      ciPassRatePercent: 90,
      busFactor: 2,
      topAuthorSharePercent: 40,
      hotspots: ['a.ts', 'b.ts'],
      coveragePercent: 81,
      qualityGatePassing: true,
    });
  });
});
