/*
 * Copyright 2026 The Backstage Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { useApi } from '@backstage/core-plugin-api';
import type {
  AssetDetails,
  AssetStatusDefinition,
} from '@gpachnanda/plugin-cbom-common';
import { Link } from 'react-router-dom';
import { cbomApiRef, type ComponentName } from '../api/CbomClient';
import { Notice } from './Notice';
import { placeOf } from './placeOf';
import { ProposeDecision } from './ProposeDecision';
import { useCanPropose } from './useCanPropose';
import { RecordLink } from './RecordLink';
import { labelOf, StatusBadge } from './status';
import { cell, Table } from './Table';
import { useAsync } from './useAsync';
import { link } from './link';

function facts(a: AssetDetails): Array<[string, string | number | undefined]> {
  return [
    ['Why', a.why],
    ['Suggested replacement', a.replacement],
    ['Rule', a.rule],
    ['Type', a.type],
    ['Primitive', a.primitive],
    ['Parameter set', a.parameterSet],
    ['Mode', a.mode],
    ['Curve', a.curve],
    ['Version', a.version],
    ['NIST quantum security level', a.quantumLevel],
    ['Expires', a.expires],
  ];
}

function Decisions(props: {
  component: ComponentName;
  asset: AssetDetails;
  statuses: AssetStatusDefinition[];
  propose: boolean;
}) {
  const { asset, component } = props;
  const status = labelOf(props.statuses, asset.status);
  const flagged = props.statuses.some(s => s.id === asset.status && s.flagged);
  const accepted = asset.decisions.some(d => d.status === 'accepted');
  const canPropose = useCanPropose(component);
  const label = asset.decisions.length
    ? 'Propose a superseding decision'
    : 'Propose a decision';
  return (
    <section aria-labelledby="cbom-decisions">
      <h3 id="cbom-decisions">Decisions</h3>
      {asset.decisions.length ? (
        <ul>
          {asset.decisions.map(d => (
            <li key={d.entityRef}>
              <RecordLink entityRef={d.entityRef}>{d.title}</RecordLink>
              <div>
                {[d.status, d.date, d.owner].filter(Boolean).join(' · ')}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p>No decision record names this asset.</p>
      )}
      {flagged && accepted && (
        <Notice alert>
          An accepted decision chose an asset that is {status}. Review it.
        </Notice>
      )}
      {flagged && canPropose.state === 'refused' && (
        <>
          <button type="button" disabled aria-describedby="cbom-propose-why">
            {label}
          </button>
          <p id="cbom-propose-why">{canPropose.why}</p>
        </>
      )}
      {flagged && canPropose.state === 'allowed' && (
        <ProposeDecision
          open={props.propose}
          label={label}
          initial={{
            componentRef: `component:${component.namespace}/${component.name}`,
            asset: asset.name,
            title: `Replace ${asset.name} in ${component.name}`,
            options: [
              `* Keep ${asset.name}`,
              `* Move to ${asset.replacement ?? 'another algorithm'}`,
            ].join('\n'),
            outcome: `Proposed: replace ${asset.name}${
              asset.replacement ? ` with ${asset.replacement}` : ''
            }. To be confirmed in review.`,
            context: [
              `${component.name} uses ${asset.name}, which is ${status}.`,
              asset.why && `${asset.why}.`,
              asset.replacement &&
                `Suggested replacement: ${asset.replacement}.`,
              asset.locations.length &&
                `Used in: ${asset.locations.map(placeOf).join(', ')}.`,
            ]
              .filter(Boolean)
              .join('\n'),
          }}
        />
      )}
    </section>
  );
}

/** One asset with everything known about it (CBOM-UI-3). */
export function AssetDetail(props: {
  component: ComponentName;
  id: string;
  statuses: AssetStatusDefinition[];
  propose: boolean;
}) {
  const api = useApi(cbomApiRef);
  const { namespace, name } = props.component;
  const found = useAsync(
    () => api.asset({ namespace, name }, props.id),
    [api, namespace, name, props.id],
  );
  const a = found.value;
  return (
    <>
      <p>
        <Link style={link} to="?">
          All assets
        </Link>
      </p>
      {found.error && <Notice alert>{found.error.message}</Notice>}
      {a && (
        <>
          <h2>{a.name}</h2>
          <p>
            <StatusBadge id={a.status} statuses={props.statuses} />
          </p>
          <dl
            style={{
              display: 'grid',
              gridTemplateColumns: 'max-content 1fr',
              gap: '6px 16px',
            }}
          >
            {facts(a)
              .filter(([, value]) => value !== undefined)
              .map(([term, value]) => (
                <div key={term} style={{ display: 'contents' }}>
                  <dt>
                    <strong>{term}</strong>
                  </dt>
                  <dd style={{ margin: 0 }}>{value}</dd>
                </div>
              ))}
          </dl>
          <h3>Where it is used</h3>
          {a.locations.length ? (
            <Table label="Where it is used" headings={['Location', 'Use']}>
              {a.locations.map(l => (
                <tr key={placeOf(l)}>
                  <td style={cell}>
                    <code>{placeOf(l)}</code>
                  </td>
                  <td style={cell}>{l.use}</td>
                </tr>
              ))}
            </Table>
          ) : (
            <p>The CBOM names no place.</p>
          )}
          <Decisions
            component={props.component}
            asset={a}
            statuses={props.statuses}
            propose={props.propose}
          />
          {a.alsoUsedBy.length > 0 && (
            <section aria-labelledby="cbom-also">
              <h3 id="cbom-also">Also uses {a.name}</h3>
              <ul>
                {a.alsoUsedBy.map(ref => (
                  <li key={ref}>
                    <RecordLink entityRef={ref} to="/cryptography" />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </>
  );
}
