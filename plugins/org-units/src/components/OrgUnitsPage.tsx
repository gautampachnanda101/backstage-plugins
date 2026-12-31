import { useApi } from '@backstage/core-plugin-api';
import { usePermission } from '@backstage/plugin-permission-react';
import {
  OrgUnitView,
  orgUnitManagePermission,
} from '@gpachnanda/plugin-org-units-common';
import { FormEvent, ReactNode, useState } from 'react';
import { useAsyncRetry } from './useAsync';
import { orgUnitsApiRef } from '../api/OrgUnitsClient';
import { Notice, Page, Panel, colors } from './ui';
import { MAX_UNITS } from './architectureWords';
import { UnitArchitecture } from './UnitArchitecture';

type Node = OrgUnitView & { children: Node[] };

function buildTree(units: OrgUnitView[]): Node[] {
  const byId = new Map(
    units.map(u => [u.id, { ...u, children: [] as Node[] }]),
  );
  const roots: Node[] = [];
  for (const n of byId.values()) {
    const parent = n.parentId ? byId.get(n.parentId) : undefined;
    (parent ? parent.children : roots).push(n);
  }
  return roots;
}

const TYPE_LABEL: Record<OrgUnitView['type'], string> = {
  org: 'Organisation',
  'sub-org': 'Sub-organisation',
  team: 'Team',
};
/** A different shape for each type, so the picture never depends on colour; the label says it in words too. */
const TYPE_SHAPE: Record<OrgUnitView['type'], string> = {
  org: '■',
  'sub-org': '◆',
  team: '●',
};

/** The unit and every unit below it. */
const idsBelow = (n: Node): string[] => [n.id, ...n.children.flatMap(idsBelow)];

function Branch(props: {
  nodes: Node[];
  /** the units that list their workspaces: none when the topologue backend does not answer (TOPO-ORG-1) */
  architecture: ReadonlySet<string>;
  onDelete(id: string): void;
  canDelete: boolean;
  depth?: number;
}) {
  const depth = props.depth ?? 0;
  return (
    <ul
      style={{
        listStyle: 'none',
        margin: 0,
        padding: 0,
        paddingLeft: depth === 0 ? 0 : 28,
        marginLeft: depth === 0 ? 0 : 12,
        borderLeft: depth === 0 ? 'none' : `2px solid ${colors.border}`,
      }}
    >
      {props.nodes.map(n => (
        <li key={n.id} style={{ position: 'relative', padding: '6px 0' }}>
          {depth > 0 && (
            <span
              aria-hidden="true"
              style={{
                position: 'absolute',
                left: -28,
                top: 24,
                width: 22,
                borderTop: `2px solid ${colors.border}`,
              }}
            />
          )}
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 10,
              flexWrap: 'wrap',
              border: `2px solid ${colors.border}`,
              borderRadius: 10,
              padding: '6px 12px',
            }}
          >
            <span aria-hidden="true">{TYPE_SHAPE[n.type]}</span>
            <strong>{n.name}</strong>
            <span>
              {TYPE_LABEL[n.type]},{' '}
              {n.source === 'config' ? 'from app-config' : 'created here'}
            </span>
            {n.children.length > 0 && (
              <span>· contains {n.children.length}</span>
            )}
          </span>
          {props.canDelete && n.source === 'db' && n.children.length === 0 && (
            <button
              type="button"
              onClick={() => props.onDelete(n.id)}
              style={{ marginLeft: 12, minHeight: 44, minWidth: 44 }}
              aria-label={`Delete ${n.name}`}
            >
              Delete
            </button>
          )}
          {props.architecture.has(n.id) && (
            <UnitArchitecture groupIds={idsBelow(n)} />
          )}
          {n.children.length > 0 && (
            <Branch
              nodes={n.children}
              architecture={props.architecture}
              onDelete={props.onDelete}
              canDelete={props.canDelete}
              depth={depth + 1}
            />
          )}
        </li>
      ))}
    </ul>
  );
}

/** The organisation tree. Units from app-config are read-only; units created here live in the database (YAML wins). */
export function OrgUnitsPage() {
  const api = useApi(orgUnitsApiRef);
  const { allowed } = usePermission({ permission: orgUnitManagePermission });
  const units = useAsyncRetry(() => api.list(), [api]);
  // optional: only when the topologue backend answers (TOPO-LINK-4)
  const architecture = useAsyncRetry(() => api.hasArchitecture(), [api]);
  const [error, setError] = useState<string>();
  const [form, setForm] = useState({
    id: '',
    name: '',
    type: 'team' as OrgUnitView['type'],
    parentId: '',
  });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.create({
        id: form.id,
        name: form.name,
        type: form.type,
        ...(form.parentId ? { parentId: form.parentId } : {}),
      });
      setForm({ id: '', name: '', type: 'team', parentId: '' });
      setError(undefined);
      units.retry();
    } catch (err) {
      setError((err as Error).message);
    }
  };
  const remove = async (id: string) => {
    try {
      await api.remove(id);
      setError(undefined);
      units.retry();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const field = (label: string, input: ReactNode) => (
    <label style={{ display: 'grid', gap: 4, marginBottom: 12 }}>
      <span>{label}</span>
      {input}
    </label>
  );

  return (
    <Page>
      {units.error && (
        <Notice kind="error">
          Could not load organisations: {units.error.message}
        </Notice>
      )}
      {units.loading && <Notice kind="info">Loading organisations…</Notice>}
      {units.value && (
        <Panel
          id="tree"
          title="Organisation tree"
          description="Units defined in app-config always win over units created here. Other plugins, such as decision records, read this tree."
        >
          <Branch
            nodes={buildTree(units.value)}
            architecture={
              new Set(
                architecture.value === true
                  ? units.value.slice(0, MAX_UNITS).map(u => u.id)
                  : [],
              )
            }
            onDelete={remove}
            canDelete={allowed}
          />
        </Panel>
      )}
      {allowed ? (
        <Panel id="add" title="Add an organisation unit">
          {error && <Notice kind="error">{error}</Notice>}
          <form onSubmit={submit} style={{ maxWidth: 420 }}>
            {field(
              'Identifier',
              <input
                required
                value={form.id}
                onChange={e => setForm({ ...form, id: e.target.value })}
                style={{ minHeight: 44 }}
                aria-describedby="id-help"
              />,
            )}
            <p id="id-help" style={{ marginTop: -8 }}>
              Lower-case letters, digits, hyphens. Used in refs such as
              group:default/payments.
            </p>
            {field(
              'Name',
              <input
                required
                value={form.name}
                onChange={e => setForm({ ...form, name: e.target.value })}
                style={{ minHeight: 44 }}
              />,
            )}
            {field(
              'Type',
              <select
                value={form.type}
                onChange={e =>
                  setForm({
                    ...form,
                    type: e.target.value as OrgUnitView['type'],
                  })
                }
                style={{ minHeight: 44 }}
              >
                <option value="org">Organisation</option>
                <option value="sub-org">Sub-organisation</option>
                <option value="team">Team</option>
              </select>,
            )}
            {field(
              'Parent',
              <select
                value={form.parentId}
                onChange={e => setForm({ ...form, parentId: e.target.value })}
                style={{ minHeight: 44 }}
              >
                <option value="">None (top level)</option>
                {(units.value ?? []).map(u => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>,
            )}
            <button type="submit" style={{ minHeight: 44, minWidth: 44 }}>
              Add unit
            </button>
          </form>
        </Panel>
      ) : (
        <Notice kind="info">
          You do not have permission to add or remove organisation units.
        </Notice>
      )}
    </Page>
  );
}
