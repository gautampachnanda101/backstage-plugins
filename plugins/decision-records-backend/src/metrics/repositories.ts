import type {
  RepositoryInsights,
  RepositoryInsightsEntity,
} from '@gpachnanda/plugin-decision-records-common';

/** One repository as the API shows it: numbers and paths only, never the rest of the entity (MET-REP-10). */
export interface RepositoryRow {
  name: string;
  namespace: string;
  owner: string;
  /** the ref of the Component whose source location this is */
  component: string;
  insights: RepositoryInsights;
}

const ns = (e: RepositoryInsightsEntity) => e.metadata.namespace ?? 'default';

const rowOf = (e: RepositoryInsightsEntity): RepositoryRow => ({
  name: e.metadata.name,
  namespace: ns(e),
  owner: e.spec.owner,
  component: `component:${ns(e)}/${e.metadata.name}`,
  insights: e.spec.insights,
});

/** The repositories sorted by name (MET-REP-10). */
export function repositoryRows(
  entities: RepositoryInsightsEntity[],
): RepositoryRow[] {
  return entities
    .map(rowOf)
    .sort(
      (a, b) =>
        a.name.localeCompare(b.name) || a.namespace.localeCompare(b.namespace),
    );
}

/** One repository by name, in the default namespace unless another is given. */
export function findRepository(
  entities: RepositoryInsightsEntity[],
  name: string,
  namespace = 'default',
): RepositoryRow | undefined {
  const found = entities.find(
    e => e.metadata.name === name && ns(e) === namespace,
  );
  return found && rowOf(found);
}
