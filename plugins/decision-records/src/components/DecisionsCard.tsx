import { useApi } from '@backstage/core-plugin-api';
import { stringifyEntityRef } from '@backstage/catalog-model';
import type { Entity } from '@backstage/catalog-model';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import type { CatalogApi, EntityFilterQuery } from '@backstage/catalog-client';
import { useEntity } from '@backstage/plugin-catalog-react';
import { Link } from 'react-router-dom';
import { useAsync } from './useAsync';
import { entityPath } from './entityLink';
import { statusLabel } from './statusLabel';
import { Notice, Panel } from './ui';

const KINDS = ['ADR', 'RFC'];
const LIMIT = 50;

const parts = (e: Entity) =>
  (e.relations ?? []).filter(r => r.type === 'hasPart').map(r => r.targetRef);

/** The catalog filter that finds every decision about this entity, or, for a domain, about what is inside it. */
async function decisionFilter(
  catalog: CatalogApi,
  entity: Entity,
): Promise<EntityFilterQuery> {
  const ref = stringifyEntityRef(entity);
  if (entity.kind === 'Group') {
    return [
      { kind: KINDS, 'relations.partOfOrg': ref },
      { kind: KINDS, 'relations.ownedBy': ref },
    ];
  }
  const direct = parts(entity);
  const nested =
    entity.kind === 'Domain' && direct.length
      ? (await catalog.getEntitiesByRefs({ entityRefs: direct })).items.flatMap(
          s => (s ? parts(s) : []),
        )
      : [];
  return { kind: KINDS, 'relations.decisionFor': [ref, ...direct, ...nested] };
}

/** Lists the ADRs and RFCs about this entity: a domain or system includes what is inside it, a group the records it owns. */
export function DecisionsCard() {
  const { entity } = useEntity();
  const catalog = useApi(catalogApiRef);
  const ref = stringifyEntityRef(entity);
  const found = useAsync(async () => {
    const filter = await decisionFilter(catalog, entity);
    return catalog.queryEntities({
      filter,
      fields: ['kind', 'metadata', 'spec.status', 'spec.statusCategory'],
      limit: LIMIT,
    });
    // the entity ref identifies the entity
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog, ref]);
  const items = found.value?.items ?? [];
  return (
    <Panel id="decisions" title="Decisions">
      {found.error && (
        <Notice kind="error">
          Could not load decisions: {found.error.message}
        </Notice>
      )}
      {found.value && items.length === 0 && (
        <Notice kind="info">
          No decision records are linked to this entity yet.
        </Notice>
      )}
      {items.length > 0 && (
        <ul>
          {items.map(r => (
            <li key={stringifyEntityRef(r)}>
              <Link to={entityPath(stringifyEntityRef(r))}>
                {r.metadata.title ?? r.metadata.name}
              </Link>{' '}
              <span>
                {r.kind} ·{' '}
                {statusLabel(
                  (r.spec as { status?: string }).status,
                  (r.spec as { statusCategory?: string }).statusCategory,
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {found.value?.pageInfo.nextCursor && (
        <Link to={`/decisions/explore?org=${encodeURIComponent(ref)}`}>
          See all in Explore
        </Link>
      )}
    </Panel>
  );
}
