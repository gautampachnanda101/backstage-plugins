import type { CatalogApi } from '@backstage/catalog-client';
import { CatalogClient } from '@backstage/catalog-client';
import { parseEntityRef } from '@backstage/catalog-model';
import type {
  FactRetriever,
  FactRetrieverContext,
} from '@backstage-community/plugin-tech-insights-node';
import {
  isRepositoryInsightsEntity,
  type RepositoryInsightsEntity,
} from '@gpachnanda/plugin-decision-records-common';
import { repositoryFacts } from './repositoryFacts';

/** Options for the repository fact retriever. @public */
export interface RepositoryFactRetrieverOptions {
  /** how to reach the catalog; the default calls it with the retriever's own credentials */
  catalogFor?: (ctx: FactRetrieverContext) => CatalogApi;
}

const PAGE = 200;

const int = (description: string) => ({
  type: 'integer' as const,
  description,
});
const float = (description: string) => ({
  type: 'float' as const,
  description,
});
const bool = (description: string) => ({
  type: 'boolean' as const,
  description,
});

/**
 * The Tech Insights fact retriever for repositories (MET-REP-3 to MET-REP-7). It reads the `repository-insights`
 * resources the catalog module wrote and attaches their facts to the Component, so it makes no source control calls
 * (ADR020, ADR027). A fact that could not be read is absent, so a check on it neither passes nor fails. @public
 */
export function createRepositoryFactRetriever(
  o: RepositoryFactRetrieverOptions,
): FactRetriever {
  const catalogFor =
    o.catalogFor ??
    ((ctx: FactRetrieverContext) =>
      new CatalogClient({ discoveryApi: ctx.discovery }));
  return {
    id: 'repositoryFactRetriever',
    version: '1.0.0',
    title: 'Repositories',
    description:
      'Pull request flow, builds, branches, ownership and hotspots of the repository of each Component, from the resources the decision-records catalog module wrote.',
    entityFilter: [{ kind: 'component' }],
    schema: {
      openPullRequests: int('Open pull requests'),
      oldestOpenPullRequestDays: int(
        'Days the oldest open pull request has been open',
      ),
      medianHoursToFirstReview: float(
        'Median hours from opening a pull request to its first review',
      ),
      medianReviewHours: float(
        'Median hours from the first review to the first approval',
      ),
      medianHoursToMerge: float(
        'Median hours from opening a pull request to its merge',
      ),
      mergedPerWeek: float('Pull requests merged per week'),
      mergedWithoutReviewPercent: int(
        'Percent of merged pull requests that had no review',
      ),
      defaultBranchCiPassing: bool(
        'The latest finished workflow run on the default branch passed',
      ),
      ciPassRatePercent: int(
        'Percent of finished workflow runs on the default branch that passed, over 30 days',
      ),
      meanCiMinutes: float('Mean minutes a workflow run takes, over 30 days'),
      ciRerunPercent: int(
        'Percent of workflow runs that were a rerun, over 30 days',
      ),
      testsPassing: bool(
        'Every check named like a test passed on the latest commit',
      ),
      staleBranchCount: int('Branches with no commit for the stale limit'),
      unmergedBranchCount: int('Branches ahead of the default branch'),
      commitsPerWeek: float('Commits on the default branch per week'),
      changedFilesPerWeek: float(
        'Files changed per week, in the newest commits that list them',
      ),
      daysSinceLastRelease: int('Days since the latest release'),
      topAuthorSharePercent: int(
        'Percent of commits made by the most active author',
      ),
      activeAuthors: int('Authors who committed in the window'),
      busFactor: int(
        'The fewest authors who made at least half of the commits',
      ),
      hasCatalogOwner: bool('The Component names an owner'),
      hotspots: {
        type: 'set' as const,
        description:
          'Paths of the files with the most changes times size; size stands in for complexity',
      },
      coveragePercent: float('Test coverage from the optional quality reader'),
      qualityGatePassing: bool(
        'The quality gate of the optional quality reader passes',
      ),
    },
    handler: async ctx => {
      const catalog = catalogFor(ctx);
      const { token } = await ctx.auth.getPluginRequestToken({
        onBehalfOf: await ctx.auth.getOwnServiceCredentials(),
        targetPluginId: 'catalog',
      });
      const out = [];
      let cursor: string | undefined;
      do {
        const page = await catalog.queryEntities(
          cursor
            ? { cursor, limit: PAGE }
            : {
                filter: [
                  { kind: 'resource', 'spec.type': 'repository-insights' },
                ],
                fields: ['kind', 'metadata', 'spec'],
                limit: PAGE,
              },
          { token },
        );
        for (const e of page.items.filter(isRepositoryInsightsEntity)) {
          out.push({
            entity: componentOf(e),
            facts: repositoryFacts(e.spec.insights),
          });
        }
        cursor = page.pageInfo.nextCursor;
      } while (cursor);
      return out;
    },
  };
}

/** The Component the resource is about: named by its annotation, else the Resource's own namespace and name. */
function componentOf(e: RepositoryInsightsEntity) {
  const ref = e.metadata.annotations?.['decisions.backstage.io/component'];
  const { namespace, name } = ref
    ? parseEntityRef(ref)
    : { namespace: e.metadata.namespace ?? 'default', name: e.metadata.name };
  return { namespace, kind: 'component', name };
}
