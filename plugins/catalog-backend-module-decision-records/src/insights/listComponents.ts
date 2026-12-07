import { CATALOG_FILTER_EXISTS } from '@backstage/catalog-client';
import type { ScmIntegrationRegistry } from '@backstage/integration';
import type { CatalogService } from '@backstage/plugin-catalog-node';
import {
  parseRepoUrl,
  repoKey,
} from '@gpachnanda/plugin-decision-records-node';
import type { ComponentRef } from './RepositoryInsightsProvider';

const ANNOTATION = 'backstage.io/source-location';
const PAGE = 200;

/**
 * Every Component whose source location is in a repository an integration supports, in pages of at most 200, with one
 * entry per repository (the first Component that names it) so a monorepo is read once (MET-REP-1).
 */
export async function listComponents(deps: {
  catalogApi: Pick<CatalogService, 'queryEntities'>;
  credentials(): Promise<
    Parameters<CatalogService['queryEntities']>[1]['credentials']
  >;
  integrations: ScmIntegrationRegistry;
}): Promise<ComponentRef[]> {
  const credentials = await deps.credentials();
  const seen = new Set<string>();
  const out: ComponentRef[] = [];
  let cursor: string | undefined;
  do {
    const page = await deps.catalogApi.queryEntities(
      cursor
        ? { cursor, limit: PAGE }
        : {
            filter: [
              {
                kind: 'Component',
                [`metadata.annotations.${ANNOTATION}`]: CATALOG_FILTER_EXISTS,
              },
            ],
            fields: [
              'kind',
              'metadata.name',
              'metadata.namespace',
              'metadata.annotations',
              'spec.owner',
            ],
            limit: PAGE,
          },
      { credentials },
    );
    for (const e of page.items) {
      const location = e.metadata.annotations?.[ANNOTATION]?.replace(
        /^url:/,
        '',
      );
      // a source location the integrations do not know (the demo's local://) falls back to the GitHub project slug
      const slug = e.metadata.annotations?.['github.com/project-slug'];
      const repo =
        (location ? parseRepoUrl(location, deps.integrations) : undefined) ??
        (slug
          ? parseRepoUrl(`https://github.com/${slug}`, deps.integrations)
          : undefined);
      if (!repo || seen.has(repoKey(repo))) continue;
      seen.add(repoKey(repo));
      const owner = e.spec?.owner;
      const projectKey = e.metadata.annotations?.['sonarqube.org/project-key'];
      out.push({
        name: e.metadata.name,
        namespace: e.metadata.namespace ?? 'default',
        ...(typeof owner === 'string' ? { owner } : {}),
        ...(projectKey ? { projectKey } : {}),
        repo,
      });
    }
    cursor = page.pageInfo.nextCursor;
  } while (cursor);
  return out;
}
