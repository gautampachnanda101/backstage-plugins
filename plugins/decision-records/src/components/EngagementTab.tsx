import { useApi } from '@backstage/core-plugin-api';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { decisionRecordsApiRef } from '../api/DecisionRecordsClient';
import type { EngagementRow } from '../api/types';
import { BarChart, countSummary } from './charts';
import { DemoDataNotice } from './DemoDataNotice';
import { entityPath } from './entityLink';
import { useAsync } from './useAsync';
import { Notice, Page, Panel, DataTable, UnitSelect, num } from './ui';

const PAGE = 25;
const SORTS: Array<[string, string]> = [
  ['comments', 'Comments'],
  ['participants', 'Participants'],
  ['hoursToFirstReview', 'Hours to first review'],
  ['title', 'Title'],
];

/** How much people took part: records ranked by engagement, and the people who took part most (MET-ENG-8). */
export function EngagementTab() {
  const api = useApi(decisionRecordsApiRef);
  const [unit, setUnit] = useState('');
  const [sort, setSort] = useState('comments');
  const [rows, setRows] = useState<EngagementRow[]>([]);
  const [total, setTotal] = useState(0);
  const [cursor, setCursor] = useState<string | undefined>();
  const [next, setNext] = useState<string | undefined>();
  const [error, setError] = useState<Error>();
  const [loading, setLoading] = useState(true);
  const units = useAsync(() => api.orgUnits(), [api]);
  const people = useAsync(
    () => api.contributors({ unit: unit || undefined, limit: 10 }),
    [api, unit],
  );

  useEffect(() => {
    setCursor(undefined);
  }, [unit, sort]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .engagement({ unit: unit || undefined, sort, cursor, limit: PAGE })
      .then(p => {
        if (cancelled) return;
        setRows(prev => (cursor ? [...prev, ...p.items] : p.items));
        setTotal(p.total);
        setNext(p.nextCursor);
        setError(undefined);
      })
      .catch(e => !cancelled && setError(e))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [api, unit, sort, cursor]);

  const top = people.value?.items ?? [];
  const nameOf = (p: { name?: string; label?: string }) => p.name ?? p.label!;
  const chartRows = top.map(p => ({ label: nameOf(p), value: p.comments }));

  return (
    <Page>
      <DemoDataNotice />
      <UnitSelect units={units.value ?? []} value={unit} onChange={setUnit} />
      <label
        style={{ display: 'inline-flex', gap: 8, margin: '0 0 12px 16px' }}
      >
        <span>Sort by</span>
        <select
          value={sort}
          onChange={e => setSort(e.target.value)}
          style={{ padding: 6, minHeight: 44 }}
        >
          {SORTS.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </label>
      <Panel
        id="engagement-records"
        title="Engagement by record"
        description="How many people reviewed and commented on each record, and how quickly the first review came."
      >
        {error && (
          <Notice kind="error">
            Could not load engagement: {error.message}
          </Notice>
        )}
        {rows.length > 0 && (
          <DataTable
            id="engagement-records"
            caption={`Showing ${rows.length} of ${total} records`}
            rows={rows}
            rowKey={r => r.ref}
            columns={[
              {
                id: 'record',
                label: 'Record',
                value: r => r.title,
                render: r => <Link to={entityPath(r.ref)}>{r.title}</Link>,
              },
              {
                id: 'comments',
                label: 'Comments',
                numeric: true,
                value: r => r.comments,
              },
              {
                id: 'reviewers',
                label: 'Reviewers',
                numeric: true,
                value: r => r.reviewers,
              },
              {
                id: 'approvals',
                label: 'Approvals',
                numeric: true,
                value: r => r.approvals,
              },
              {
                id: 'participants',
                label: 'Participants',
                numeric: true,
                value: r => r.participants,
              },
              {
                id: 'first',
                label: 'Hours to first review',
                numeric: true,
                value: r => r.hoursToFirstReview ?? Number.MAX_SAFE_INTEGER,
                render: r => num(r.hoursToFirstReview ?? null),
              },
              {
                id: 'threads',
                label: 'Unresolved threads',
                numeric: true,
                value: r => r.unresolvedThreads,
              },
            ]}
          />
        )}
        {!loading && !error && rows.length === 0 && (
          <Notice kind="info">No records match.</Notice>
        )}
        {loading && <Notice kind="info">Loading engagement…</Notice>}
        {next && !loading && (
          <button
            type="button"
            onClick={() => setCursor(next)}
            style={{ minHeight: 44, minWidth: 44, marginTop: 12 }}
          >
            Show more
          </button>
        )}
      </Panel>
      <Panel
        id="contributors"
        title="Top contributors"
        description="The people who commented and reviewed most. Each person is counted once per record."
      >
        {people.error && (
          <Notice kind="info">
            Top contributors are not available: {people.error.message}
          </Notice>
        )}
        {people.value && top.length === 0 && (
          <p>No one has reviewed or commented yet.</p>
        )}
        {top.length > 0 && (
          <>
            <BarChart
              id="contributors"
              title="Comments by person"
              summary={countSummary(
                'comments',
                chartRows.map(r => ({ label: r.label, value: r.value })),
              )}
              itemLabel="Person"
              valueLabel="Comments"
              rows={chartRows}
            />
            {top.some(p => p.label !== undefined) && (
              <Notice kind="info">
                Names are hidden. Set decisionRecords.privacy.showLogins to true
                to show GitHub logins for people who are not in the catalog.
              </Notice>
            )}
            <DataTable
              id="top-contributors"
              caption="Top contributors"
              rows={top}
              rowKey={p => p.id}
              columns={[
                { id: 'person', label: 'Person', value: nameOf },
                {
                  id: 'comments',
                  label: 'Comments',
                  numeric: true,
                  value: p => p.comments,
                },
                {
                  id: 'reviews',
                  label: 'Reviews',
                  numeric: true,
                  value: p => p.reviews,
                },
                {
                  id: 'approvals',
                  label: 'Approvals',
                  numeric: true,
                  value: p => p.approvals,
                },
                {
                  id: 'records',
                  label: 'Records',
                  numeric: true,
                  value: p => p.records,
                },
              ]}
            />
          </>
        )}
      </Panel>
    </Page>
  );
}
