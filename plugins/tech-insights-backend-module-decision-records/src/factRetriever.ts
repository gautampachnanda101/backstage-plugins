import type { CatalogApi } from '@backstage/catalog-client';
import { CatalogClient } from '@backstage/catalog-client';
import type {
  FactRetriever,
  FactRetrieverContext,
} from '@backstage-community/plugin-tech-insights-node';
import { computeDecisionFacts } from './facts';

/** Options for the decision fact retriever. @public */
export interface DecisionFactRetrieverOptions {
  /** days without activity before an open record counts as stale */
  staleProposalDays: number;
  /** how to reach the catalog; the default calls it with the retriever's own credentials */
  catalogFor?: (ctx: FactRetrieverContext) => CatalogApi;
  now?: () => Date;
}

const PAGE = 200;

/** The Tech Insights fact retriever for ADRs and RFCs. Reads the entities the catalog module made, so it makes no git calls. @public */
export function createDecisionFactRetriever(
  o: DecisionFactRetrieverOptions,
): FactRetriever {
  const catalogFor =
    o.catalogFor ??
    ((ctx: FactRetrieverContext) =>
      new CatalogClient({ discoveryApi: ctx.discovery }));
  const now = o.now ?? (() => new Date());
  return {
    id: 'decisionRecordsFactRetriever',
    version: '1.0.0',
    title: 'Decision records',
    description:
      'Git activity, review and quality facts for each ADR and RFC, from the entities the decision-records catalog module produced.',
    entityFilter: [{ kind: 'adr' }, { kind: 'rfc' }],
    schema: {
      statusCategory: {
        type: 'string',
        description: 'open, accepted, rejected, retired or superseded',
      },
      daysSinceLastActivity: {
        type: 'integer',
        description: 'Days since the last commit or pull request activity',
      },
      daysOpen: {
        type: 'integer',
        description: 'Days an open record has existed',
      },
      daysToDecision: {
        type: 'integer',
        description: 'Days from the first commit to the merge that decided it',
      },
      commitCount: {
        type: 'integer',
        description: 'Commits that touched the record',
      },
      openPullRequests: {
        type: 'integer',
        description: 'Open pull requests that change the record',
      },
      reviewComments: {
        type: 'integer',
        description: 'Review comments across its pull requests',
      },
      unresolvedThreads: {
        type: 'integer',
        description: 'Review threads still open',
      },
      isStaleOpen: {
        type: 'boolean',
        description: 'Open, and no activity for longer than the stale limit',
      },
      reviewedBeforeMerge: {
        type: 'boolean',
        description: 'The latest merged pull request had an approval',
      },
      reviewNotOverdue: {
        type: 'boolean',
        description: 'An accepted record is not past its review date',
      },
      hasOwner: { type: 'boolean', description: 'The record names an owner' },
      hasRequiredLinks: {
        type: 'boolean',
        description: 'An ADR names what it is a decision for',
      },
      completenessPercent: {
        type: 'integer',
        description:
          'How complete the record is against its template, 0 to 100',
      },
      findingCount: {
        type: 'integer',
        description: 'Findings from the last scan',
      },
      participantCount: {
        type: 'integer',
        description: 'People who reviewed or commented, counted once each',
      },
      reviewerCount: {
        type: 'integer',
        description: 'People who reviewed its pull requests',
      },
      commenterCount: {
        type: 'integer',
        description: 'People who commented on its pull requests',
      },
      hoursToFirstReview: {
        type: 'float',
        description:
          'Median hours from opening a pull request to its first review',
      },
    },
    handler: async ctx => {
      const catalog = catalogFor(ctx);
      const { token } = await ctx.auth.getPluginRequestToken({
        onBehalfOf: await ctx.auth.getOwnServiceCredentials(),
        targetPluginId: 'catalog',
      });
      const at = now();
      const out = [];
      let cursor: string | undefined;
      do {
        const page = await catalog.queryEntities(
          cursor
            ? { cursor, limit: PAGE }
            : {
                filter: [{ kind: 'adr' }, { kind: 'rfc' }],
                fields: ['kind', 'metadata.namespace', 'metadata.name', 'spec'],
                limit: PAGE,
              },
          { token },
        );
        for (const e of page.items) {
          out.push({
            entity: {
              namespace: e.metadata.namespace ?? 'default',
              kind: e.kind,
              name: e.metadata.name,
            },
            facts: { ...computeDecisionFacts(e, at, o.staleProposalDays) },
          });
        }
        cursor = page.pageInfo.nextCursor;
      } while (cursor);
      return out;
    },
  };
}
