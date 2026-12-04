import { useApi } from '@backstage/core-plugin-api';
import { stringifyEntityRef } from '@backstage/catalog-model';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { Link } from 'react-router-dom';
import { useAsync } from './useAsync';
import { entityPath } from './entityLink';
import { statusLabel } from './statusLabel';
import { Notice } from './ui';

const LIMIT = 6;

/** Home page widget: proposals still waiting for a decision. */
export function OpenProposalsWidget() {
  const catalog = useApi(catalogApiRef);
  const found = useAsync(
    () =>
      catalog.queryEntities({
        filter: { kind: ['ADR', 'RFC'], 'spec.statusCategory': 'open' },
        fields: ['kind', 'metadata', 'spec.status', 'spec.statusCategory'],
        limit: LIMIT,
      }),
    [catalog],
  );
  const items = found.value?.items ?? [];
  return (
    <div>
      {found.error && (
        <Notice kind="error">
          Could not load proposals: {found.error.message}
        </Notice>
      )}
      {found.value && items.length === 0 && (
        <Notice kind="info">Nothing is waiting for a decision.</Notice>
      )}
      {items.length > 0 && (
        <ul style={{ margin: 0, paddingLeft: 20 }}>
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
      <p>
        <Link to="/decisions/explore">See all decisions</Link>
      </p>
    </div>
  );
}
