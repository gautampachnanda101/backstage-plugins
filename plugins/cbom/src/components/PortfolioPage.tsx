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
  AssetStatusDefinition,
  Portfolio,
  PortfolioOwner,
} from '@gpachnanda/plugin-cbom-common';
import { type ReactNode, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { cbomApiRef } from '../api/CbomClient';
import { Notice } from './Notice';
import { Pager } from './Pager';
import { RecordLink } from './RecordLink';
import { labelOf, lookOf, StatusBadge } from './status';
import { cell, Table } from './Table';
import { useAsync } from './useAsync';
import { link } from './link';

const VIEWS = [
  ['organisation', 'By organisation'],
  ['algorithm', 'By algorithm'],
  ['certificates', 'Expiring certificates'],
] as const;

const shortName = (ref: string) => ref.replace(/^group:(default\/)?/, '');

const total = (owners: PortfolioOwner[], of: (o: PortfolioOwner) => number) =>
  owners.reduce((sum, o) => sum + of(o), 0);

/** The counts as a bar, and the same counts in words for those who cannot see it. */
function Mix(props: {
  counts: Record<string, number>;
  statuses: AssetStatusDefinition[];
}) {
  const present = props.statuses.filter(s => props.counts[s.id]);
  return (
    <>
      <div
        aria-hidden="true"
        style={{ display: 'flex', gap: 2, height: 14, minWidth: 160 }}
      >
        {present.map(s => (
          <div
            key={s.id}
            style={{
              flexGrow: props.counts[s.id],
              background: lookOf(s.id).colour,
            }}
          />
        ))}
      </div>
      <small>
        {present
          .map(s => `${props.counts[s.id]} ${s.label.toLowerCase()}`)
          .join(', ') || 'nothing read'}
      </small>
    </>
  );
}

function Tiles(props: { portfolio: Portfolio }) {
  const { owners, statuses, expiring, expiryWindowDays } = props.portfolio;
  const components = total(owners, o => o.components);
  const tiles: Array<[string, ReactNode]> = [
    [
      'components with a CBOM',
      `${components - total(owners, o => o.unreadable)} / ${components}`,
    ],
    ...statuses
      .filter(s => s.flagged)
      .map((s): [string, ReactNode] => [
        labelOf(statuses, s.id),
        total(owners, o => o.counts[s.id] ?? 0),
      ]),
    [`certificates expiring in ${expiryWindowDays} days`, expiring],
  ];
  return (
    <ul
      aria-label="Across the organisation"
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: 12,
        listStyle: 'none',
        padding: 0,
      }}
    >
      {tiles.map(([label, value]) => (
        <li
          key={label}
          style={{
            border: '1px solid #76767666',
            borderRadius: 8,
            padding: 16,
            flex: '1 1 180px',
          }}
        >
          <strong style={{ fontSize: 28 }}>{value}</strong>
          <div>{label}</div>
        </li>
      ))}
    </ul>
  );
}

function ByOrganisation(props: { portfolio: Portfolio }) {
  const { owners, statuses } = props.portfolio;
  const flagged = statuses.filter(s => s.flagged);
  return (
    <>
      <Table
        label="By owner"
        headings={[
          'Owner',
          'Components with CBOM',
          ...flagged.map(s => s.label),
          'Flagged assets with a decision',
          'Mix',
        ]}
      >
        {owners.map(o => (
          <tr key={o.owner}>
            <th scope="row" style={cell}>
              <Link style={link} to={`?owner=${encodeURIComponent(o.owner)}`}>
                {shortName(o.owner)}
              </Link>
            </th>
            <td style={cell}>
              {o.components - o.unreadable} of {o.components}
            </td>
            {flagged.map(s => (
              <td key={s.id} style={cell}>
                {o.counts[s.id] ?? 0}
              </td>
            ))}
            <td style={cell}>
              {o.decided} of {o.flagged}
            </td>
            <td style={cell}>
              <Mix counts={o.counts} statuses={statuses} />
            </td>
          </tr>
        ))}
      </Table>
      <p>A component with no CBOM has not been checked: zero is not clean.</p>
    </>
  );
}

/** One page of a list the backend pages, with what to say when it is empty. */
function Paged<T>(props: {
  load: (offset: number) => Promise<{ items: T[]; total: number }>;
  empty: string;
  render: (items: T[]) => ReactNode;
}) {
  const [offset, setOffset] = useState(0);
  const page = useAsync(() => props.load(offset), [offset]);
  if (page.error) return <Notice alert>{page.error.message}</Notice>;
  if (!page.value) return <p role="status">Loading…</p>;
  if (!page.value.total) return <Notice>{props.empty}</Notice>;
  return (
    <>
      {props.render(page.value.items)}
      <Pager
        offset={offset}
        shown={page.value.items.length}
        total={page.value.total}
        onTurn={setOffset}
      />
    </>
  );
}

function OwnerComponents(props: {
  owner: string;
  statuses: AssetStatusDefinition[];
}) {
  const api = useApi(cbomApiRef);
  return (
    <>
      <p>
        <Link style={link} to="?">
          All owners
        </Link>
      </p>
      <h2>{shortName(props.owner)}</h2>
      <Paged
        key={props.owner}
        load={offset => api.ownerComponents(props.owner, offset)}
        empty="This owner has no components."
        render={items => (
          <Table label="Components" headings={['Component', 'CBOM', 'Mix']}>
            {items.map(c => (
              <tr key={c.entityRef}>
                <th scope="row" style={cell}>
                  <RecordLink entityRef={c.entityRef} to="/cryptography" />
                </th>
                <td style={cell}>
                  {c.state === 'ok' ? `${c.total} assets` : c.state}
                </td>
                <td style={cell}>
                  <Mix counts={c.counts} statuses={props.statuses} />
                </td>
              </tr>
            ))}
          </Table>
        )}
      />
    </>
  );
}

function ByAlgorithm(props: { statuses: AssetStatusDefinition[] }) {
  const api = useApi(cbomApiRef);
  return (
    <Paged
      load={offset => api.algorithms(offset)}
      empty="No assets have been read yet."
      render={items => (
        <Table label="By algorithm" headings={['Name', 'Status', 'Used by']}>
          {items.map(a => (
            <tr key={a.name}>
              <th scope="row" style={cell}>
                {a.name}
              </th>
              <td style={cell}>
                <StatusBadge id={a.status} statuses={props.statuses} />
              </td>
              <td style={cell}>
                {a.components.map((ref, i) => (
                  <span key={ref}>
                    {i > 0 && ', '}
                    <RecordLink entityRef={ref} to="/cryptography" />
                  </span>
                ))}
              </td>
            </tr>
          ))}
        </Table>
      )}
    />
  );
}

function Certificates() {
  const api = useApi(cbomApiRef);
  return (
    <Paged
      load={offset => api.certificates(offset)}
      empty="No certificate expires soon."
      render={items => (
        <Table
          label="Expiring certificates"
          headings={['Certificate', 'Component', 'Expires']}
        >
          {items.map(c => (
            <tr key={`${c.entityRef} ${c.assetId}`}>
              <th scope="row" style={cell}>
                <RecordLink
                  entityRef={c.entityRef}
                  to={`/cryptography?asset=${encodeURIComponent(c.assetId)}`}
                >
                  {c.name}
                </RecordLink>
              </th>
              <td style={cell}>
                <RecordLink entityRef={c.entityRef} to="/cryptography" />
              </td>
              <td style={cell}>
                {c.expires.slice(0, 10)}
                {Date.parse(c.expires) < Date.now() && ' (expired)'}
              </td>
            </tr>
          ))}
        </Table>
      )}
    />
  );
}

/** The organisation's cryptography: by owner, by algorithm, and what expires (SPEC-12 §7). */
export function PortfolioPage() {
  const api = useApi(cbomApiRef);
  const [params] = useSearchParams();
  const loaded = useAsync(() => api.portfolio(), [api]);
  const view = params.get('view') ?? 'organisation';
  const owner = params.get('owner');

  return (
    <main style={{ padding: 24 }}>
      <h1>Cryptography</h1>
      {loaded.error && <Notice alert>{loaded.error.message}</Notice>}
      {!loaded.value && !loaded.error && <p role="status">Loading…</p>}
      {loaded.value && (
        <>
          <Tiles portfolio={loaded.value} />
          <nav aria-label="Views" style={{ display: 'flex', gap: 16 }}>
            {VIEWS.map(([id, label]) => (
              <Link
                key={id}
                to={`?view=${id}`}
                aria-current={view === id ? 'page' : undefined}
                style={{ ...link, fontWeight: view === id ? 700 : 400 }}
              >
                {label}
              </Link>
            ))}
          </nav>
          {view === 'algorithm' && (
            <ByAlgorithm statuses={loaded.value.statuses} />
          )}
          {view === 'certificates' && <Certificates />}
          {view === 'organisation' &&
            (owner ? (
              <OwnerComponents owner={owner} statuses={loaded.value.statuses} />
            ) : (
              <ByOrganisation portfolio={loaded.value} />
            ))}
        </>
      )}
    </main>
  );
}
