import { useApi } from '@backstage/core-plugin-api';
import { useAsyncRetry } from './useAsync';
import { orgUnitsApiRef } from '../api/OrgUnitsClient';
import { MAX_GROUPS, STATE_WORDS } from './architectureWords';

/** `ref` is `kind:namespace/name`; the Architecture tab of that entity. */
const tabOf = (ref: string) => {
  const [kind, rest] = ref.split(':');
  const [namespace, name] = rest.split('/');
  return `/catalog/${namespace}/${kind}/${name}/architecture`;
};

/**
 * The workspaces that a unit's group and the groups below it own (TOPO-ORG-1). It shows nothing while it loads, when
 * the unit owns none, and when the topologue backend answers an error (TOPO-LINK-4).
 */
export function UnitArchitecture(props: { groupIds: string[] }) {
  const api = useApi(orgUnitsApiRef);
  const refs = props.groupIds
    .slice(0, MAX_GROUPS)
    .map(id => `group:default/${id}`);
  const found = useAsyncRetry(
    () => api.architecture(refs).catch(() => []),
    [api, refs.join(',')],
  );
  const items = found.value ?? [];
  if (!items.length) return null;
  return (
    <details style={{ margin: '4px 0 0 12px' }}>
      <summary style={{ minHeight: 24, cursor: 'pointer' }}>
        Architecture ({items.length})
      </summary>
      <ul>
        {items.map(i => (
          <li key={i.entityRef}>
            <a
              href={tabOf(i.entityRef)}
              style={{ textDecoration: 'underline' }}
            >
              {i.workspace?.title ?? i.entityRef.split('/')[1]}
            </a>{' '}
            · {STATE_WORDS[i.state] ?? i.state}
          </li>
        ))}
      </ul>
    </details>
  );
}
