import { useApi } from '@backstage/core-plugin-api';
import { Link } from 'react-router-dom';
import {
  decisionRecordsApiRef,
  type RecordRef,
} from '../api/DecisionRecordsClient';
import type { Neighbour, Relation } from '../api/types';
import { entityPath } from './entityLink';
import { useAsync } from './useAsync';
import { Notice, Panel, Table, Td } from './ui';

const RELATION: Record<Relation, string> = {
  supersedes: 'Supersedes',
  implements: 'Implements',
  relatesTo: 'Relates to',
  decisionFor: 'Decision for',
};

const W = 560;
const H = 260;
const ink = 'currentColor';

/** The record in the middle, direct links on a ring around it, links at two steps on an outer ring (FE-VIS-9). */
function Graph(props: { title: string; summary: string; items: Neighbour[] }) {
  const near = props.items.filter(n => n.depth === 1);
  const far = props.items.filter(n => n.depth === 2);
  const at = (i: number, n: number, rx: number, ry: number) => {
    const a = (2 * Math.PI * i) / n - Math.PI / 2;
    return [W / 2 + rx * Math.cos(a), H / 2 + ry * Math.sin(a)] as const;
  };
  const nodes = [
    ...near.map((n, i) => ({ n, p: at(i, near.length, 150, 80) })),
    ...far.map((n, i) => ({ n, p: at(i, far.length, 240, 112) })),
  ];
  return (
    <svg
      role="img"
      aria-label={props.summary}
      viewBox={`0 0 ${W} ${H}`}
      style={{ width: '100%', height: 'auto', maxWidth: W }}
    >
      <title>{props.title}</title>
      <desc>{props.summary}</desc>
      <g aria-hidden="true">
        {nodes.map(({ n, p }) => (
          <line
            key={`l-${n.ref}-${n.relation}`}
            x1={W / 2}
            y1={H / 2}
            x2={p[0]}
            y2={p[1]}
            stroke={ink}
            strokeWidth={2}
            strokeDasharray={n.depth === 2 ? '4 4' : undefined}
          />
        ))}
        <circle data-node cx={W / 2} cy={H / 2} r={10} fill={ink} />
        {nodes.map(({ n, p }) => (
          <g key={`n-${n.ref}-${n.relation}`}>
            {n.kind === 'component' ? (
              <rect
                data-node
                x={p[0] - 7}
                y={p[1] - 7}
                width={14}
                height={14}
                fill={ink}
              />
            ) : (
              <circle data-node cx={p[0]} cy={p[1]} r={7} fill={ink} />
            )}
            <text
              x={p[0]}
              y={p[1] - 12}
              textAnchor="middle"
              fontSize={11}
              fill={ink}
            >
              {n.title}
            </text>
          </g>
        ))}
      </g>
    </svg>
  );
}

/** The records and things a record is connected to, as a graph and as a list that carries the same relations (MET-LNK-5, CNV-A11Y-9). */
export function LinksPanel(props: { recordRef: RecordRef; title: string }) {
  const { kind, namespace, name } = props.recordRef;
  const api = useApi(decisionRecordsApiRef);
  const data = useAsync(
    () => api.recordLinks({ kind, namespace, name }),
    [api, kind, namespace, name],
  );
  const items = data.value?.items ?? [];
  const direct = items.filter(n => n.depth === 1).length;
  const summary = `${props.title} has ${items.length} connection${
    items.length === 1 ? '' : 's'
  }: ${direct} direct and ${items.length - direct} at two links.`;
  return (
    <Panel
      id="links"
      title="Connections"
      description="Records and things within two links of this record."
    >
      {data.error && (
        <Notice kind="info">
          Links are not available: {data.error.message}
        </Notice>
      )}
      {data.value && items.length === 0 && (
        <p>This record is not linked to anything yet.</p>
      )}
      {items.length > 0 && (
        <>
          <Graph title="Connections" summary={summary} items={items} />
          <Table
            caption="Connected records"
            columns={['Record', 'Kind', 'Relation', 'Distance']}
          >
            {items.map(n => (
              <tr key={`${n.ref}-${n.relation}-${n.direction}`}>
                <Td>
                  <Link to={entityPath(n.ref)}>{n.title}</Link>
                </Td>
                <Td>{n.kind}</Td>
                <Td>
                  {RELATION[n.relation]}{' '}
                  {n.direction === 'out'
                    ? '(this record points to it)'
                    : '(it points to this record)'}
                </Td>
                <Td numeric>{n.depth}</Td>
              </tr>
            ))}
          </Table>
        </>
      )}
    </Panel>
  );
}
