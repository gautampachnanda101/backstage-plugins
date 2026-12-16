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
  AssetQuery,
  AssetStatusDefinition,
} from '@gpachnanda/plugin-cbom-common';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { cbomApiRef, type ComponentName } from '../api/CbomClient';
import { Notice } from './Notice';
import { placeOf } from './placeOf';
import { StatusBadge } from './status';
import { useAsync } from './useAsync';

const PAGE = 25;
const TYPES = ['algorithm', 'certificate', 'protocol', 'key', 'other'];
const cell = {
  textAlign: 'left',
  padding: '8px 10px',
  borderBottom: '1px solid #76767666',
  verticalAlign: 'top',
} as const;

/** The assets, worst first, filtered and a page at a time (CBOM-UI-2). */
export function AssetTable(props: {
  component: ComponentName;
  statuses: AssetStatusDefinition[];
}) {
  const api = useApi(cbomApiRef);
  const { namespace, name } = props.component;
  const [query, setQuery] = useState<AssetQuery>({ offset: 0, limit: PAGE });
  const page = useAsync(
    () => api.assets({ namespace, name }, query),
    [api, namespace, name, query],
  );
  const filter = (change: AssetQuery) =>
    setQuery(q => ({ ...q, ...change, offset: 0 }));
  const turn = (by: number) =>
    setQuery(q => ({ ...q, offset: (q.offset as number) + by }));
  const offset = query.offset as number;
  const items = page.value?.items ?? [];
  const total = page.value?.total ?? 0;

  return (
    <section aria-labelledby="cbom-assets">
      <h2 id="cbom-assets">Assets</h2>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
        <label>
          Status{' '}
          <select
            onChange={e => filter({ status: e.target.value || undefined })}
          >
            <option value="">All</option>
            {props.statuses.map(s => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Type{' '}
          <select
            onChange={e =>
              filter({
                type: (e.target.value || undefined) as AssetQuery['type'],
              })
            }
          >
            <option value="">All</option>
            {TYPES.map(t => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label>
          Name contains{' '}
          <input
            type="search"
            onChange={e => filter({ q: e.target.value || undefined })}
          />
        </label>
      </div>
      {page.error && <Notice alert>{page.error.message}</Notice>}
      {page.value && total === 0 && <Notice>No asset matches.</Notice>}
      {total > 0 && (
        <>
          {/* a narrow screen scrolls the table, not the page; focus lets a keyboard scroll it */}
          <div
            role="region"
            aria-label="Asset list"
            // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- axe: a scrollable region takes focus
            tabIndex={0}
            style={{ overflowX: 'auto' }}
          >
            <table
              aria-labelledby="cbom-assets"
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                marginTop: 12,
              }}
            >
              <thead>
                <tr>
                  {['Asset', 'Type', 'Used in', 'Status'].map(h => (
                    <th key={h} scope="col" style={cell}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {items.map(a => (
                  <tr key={a.id}>
                    <th scope="row" style={cell}>
                      <Link to={`?asset=${encodeURIComponent(a.id)}`}>
                        {a.name}
                      </Link>
                    </th>
                    <td style={cell}>{a.primitive ?? a.type}</td>
                    <td style={cell}>
                      {a.locations[0] && placeOf(a.locations[0])}
                      {a.locations.length > 1 &&
                        ` and ${a.locations.length - 1} more`}
                    </td>
                    <td style={cell}>
                      <StatusBadge id={a.status} statuses={props.statuses} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>
            <button
              type="button"
              disabled={offset === 0}
              onClick={() => turn(-PAGE)}
            >
              Previous
            </button>{' '}
            <span role="status">{`${offset + 1}–${
              offset + items.length
            } of ${total}`}</span>{' '}
            <button
              type="button"
              disabled={offset + PAGE >= total}
              onClick={() => turn(PAGE)}
            >
              Next
            </button>
          </p>
        </>
      )}
    </section>
  );
}
