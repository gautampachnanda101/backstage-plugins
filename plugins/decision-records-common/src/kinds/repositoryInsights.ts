import type { Entity } from '@backstage/catalog-model';

/** `spec.type` of the Resource entity that carries one repository's facts (MET-REP-11, ADR027). @public */
export const REPOSITORY_INSIGHTS_TYPE = 'repository-insights';

/** A file that changes often and is large: the change count times the size is its rank (MET-REP-7). @public */
export type Hotspot = { path: string; changes: number; bytes: number };

/**
 * The facts of one repository: numbers and paths only, never a login, a name or file content. A fact that could not be
 * read is left out, never zero (MET-REP-11). @public
 */
export type RepositoryInsights = {
  collectedAt: string;
  headSha: string;
  windowDays: number;
  pullRequests: {
    openPullRequests: number;
    oldestOpenPullRequestDays?: number;
    medianHoursToFirstReview?: number;
    medianReviewHours?: number;
    medianHoursToMerge?: number;
    mergedPerWeek: number;
    mergedWithoutReviewPercent?: number;
  };
  ci?: {
    defaultBranchCiPassing?: boolean;
    ciPassRatePercent?: number;
    meanCiMinutes?: number;
    ciRerunPercent?: number;
    testsPassing?: boolean;
  };
  branches: {
    staleBranchCount: number;
    unmergedBranchCount: number;
    commitsPerWeek: number;
    changedFilesPerWeek: number;
    daysSinceLastRelease?: number;
  };
  ownership: {
    topAuthorSharePercent?: number;
    activeAuthors: number;
    busFactor?: number;
    hasCatalogOwner: boolean;
  };
  hotspots?: Hotspot[];
  quality?: { coveragePercent?: number; qualityGatePassing?: boolean };
};

/** The Resource entity of one repository. @public */
export interface RepositoryInsightsEntity extends Entity {
  kind: 'Resource';
  spec: {
    type: typeof REPOSITORY_INSIGHTS_TYPE;
    owner: string;
    insights: RepositoryInsights;
  };
}

/** Whether an entity is a repository insights entity. @public */
export function isRepositoryInsightsEntity(
  e: Entity,
): e is RepositoryInsightsEntity {
  return (
    e.kind === 'Resource' &&
    e.spec?.type === REPOSITORY_INSIGHTS_TYPE &&
    typeof e.spec.insights === 'object' &&
    e.spec.insights !== null
  );
}
