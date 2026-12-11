import type { RepositoryInsights } from '@gpachnanda/plugin-decision-records-common';

/** The values a Tech Insights fact can hold. @public */
export type RepositoryFacts = Record<string, number | boolean | string[]>;

/**
 * The facts of MET-REP-3 to MET-REP-7 as flat Tech Insights facts. A fact that could not be read is not there at all
 * (MET-REP-11), so a check on it does not pass or fail on a guess. The hotspot fact lists paths only.
 * @public
 */
export function repositoryFacts(i: RepositoryInsights): RepositoryFacts {
  const all: Record<string, number | boolean | string[] | undefined> = {
    ...i.pullRequests,
    // the weekly series is for the record page, not a flat fact
    weekly: undefined,
    ...i.ci,
    ...i.branches,
    ...i.ownership,
    ...i.quality,
    hotspots: i.hotspots?.map(h => h.path),
  };
  return Object.fromEntries(
    Object.entries(all).filter(([, v]) => v !== undefined),
  ) as RepositoryFacts;
}
