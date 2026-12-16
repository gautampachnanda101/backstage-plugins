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
import type { AssetStatusDefinition } from '@gpachnanda/plugin-cbom-common';
import { Link } from 'react-router-dom';
import { cbomApiRef, type ComponentName } from '../api/CbomClient';
import { Notice } from './Notice';
import { placeOf } from './placeOf';
import { StatusBadge } from './status';
import { useAsync } from './useAsync';

/** One asset with everything kept for it (CBOM-UI-3). */
export function AssetDetail(props: {
  component: ComponentName;
  id: string;
  statuses: AssetStatusDefinition[];
}) {
  const api = useApi(cbomApiRef);
  const { namespace, name } = props.component;
  const found = useAsync(
    () => api.asset({ namespace, name }, props.id),
    [api, namespace, name, props.id],
  );
  const a = found.value;
  const facts: Array<[string, string | number | undefined]> = a
    ? [
        ['Type', a.type],
        ['Primitive', a.primitive],
        ['Parameter set', a.parameterSet],
        ['Mode', a.mode],
        ['Curve', a.curve],
        ['Version', a.version],
        ['NIST quantum security level', a.quantumLevel],
        ['Expires', a.expires],
      ]
    : [];
  return (
    <>
      <p>
        <Link to="?">All assets</Link>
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
            {facts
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
          <h3>Used in</h3>
          {a.locations.length ? (
            <ul>
              {a.locations.map(placeOf).map(place => (
                <li key={place}>
                  <code>{place}</code>
                </li>
              ))}
            </ul>
          ) : (
            <p>The CBOM names no place.</p>
          )}
        </>
      )}
    </>
  );
}
