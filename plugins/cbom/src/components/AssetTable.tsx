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
import { cbomApiRef, type ComponentName, PAGE_SIZE } from '../api/CbomClient';
import { Notice } from './Notice';
import { Pager } from './Pager';
import { useCanPropose } from './useCanPropose';
import { placeOf } from './placeOf';
import { RecordLink } from './RecordLink';
import { StatusBadge } from './status';
import { cell, Table } from './Table';
import { useAsync } from './useAsync';
import { link } from './link';

const TYPES = ['algorithm', 'certificate', 'protocol', 'key', 'other'];

/** The assets, worst first, filtered and a page at a time (CBOM-UI-2). */
export function AssetTable(props: {
  component: ComponentName;
  statuses: AssetStatusDefinition[];
}) {
  const api = useApi(cbomApiRef);
  const { namespace, name } = props.component;
  const [query, setQuery] = useState<AssetQuery>({
    offset: 0,
    limit: PAGE_SIZE,
  });
  const page = useAsync(
    () => api.assets({ namespace, name }, query),
    [api, namespace, name, query],
  );
  const filter = (change: AssetQuery) =>
    setQuery(q => ({ ...q, ...change, offset: 0 }));
  const items = page.value?.items ?? [];
  const total = page.value?.total ?? 0;
  const flagged = new Set(props.statuses.filter(s => s.flagged).map(s => s.id));
  const canPropose = useCanPropose(props.component);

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
          <Table
            label="Assets"
            headings={['Asset', 'Type', 'Used in', 'Status', 'Decision']}
          >
            {items.map(a => (
              <tr key={a.id}>
                <th scope="row" style={cell}>
                  <Link style={link} to={`?asset=${encodeURIComponent(a.id)}`}>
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
                <td style={cell}>
                  {a.decisions.map(d => (
                    <div key={d.entityRef}>
                      <RecordLink entityRef={d.entityRef}>{d.title}</RecordLink>
                    </div>
                  ))}
                  {!a.decisions.length && flagged.has(a.status) && (
                    <>
                      None
                      {canPropose.state === 'allowed' && (
                        <>
                          {' · '}
                          <Link
                            style={link}
                            aria-label={`Propose a decision for ${a.name}`}
                            to={`?asset=${encodeURIComponent(a.id)}&propose`}
                          >
                            Propose a decision
                          </Link>
                        </>
                      )}
                      {canPropose.state === 'refused' &&
                        ' · proposing a decision is not available'}
                    </>
                  )}
                </td>
              </tr>
            ))}
          </Table>
          <Pager
            offset={query.offset as number}
            shown={items.length}
            total={total}
            onTurn={offset => setQuery(q => ({ ...q, offset }))}
          />
        </>
      )}
    </section>
  );
}
