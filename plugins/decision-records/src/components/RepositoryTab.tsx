import { useApi } from '@backstage/core-plugin-api';
import { useState } from 'react';
import { decisionRecordsApiRef } from '../api/DecisionRecordsClient';
import type { RepositoryRow } from '../api/types';
import { BarChart, Gauge, Heatmap, StackedBar } from './charts';
import { DemoDataNotice } from './DemoDataNotice';
import { usePaged } from './usePaged';
import { Notice, Page, Panel, Table, Td, num } from './ui';

const PAGE = 25;
const BUS_FACTOR_MAX = 5;

/** Waiting for a first review, in review, then waiting to merge; a part that cannot be worked out is "not enough data". */
function leadTime(r: RepositoryRow) {
  const {
    medianHoursToFirstReview: first,
    medianReviewHours: review,
    medianHoursToMerge: merge,
  } = r.insights.pullRequests;
  const rest =
    first === undefined || review === undefined || merge === undefined
      ? null
      : Math.max(0, Math.round((merge - first - review) * 10) / 10);
  return [
    { label: 'Waiting for a first review', value: first ?? null },
    { label: 'In review', value: review ?? null },
    { label: 'Waiting to merge', value: rest },
  ];
}

function busFactorMeaning(r: RepositoryRow): string {
  const n = r.insights.ownership.busFactor;
  if (n === undefined) {
    return `No commits in the last ${r.insights.windowDays} days.`;
  }
  return n === 1
    ? 'One person wrote half of the commits. If they leave, that knowledge leaves with them.'
    : `${n} people wrote half of the commits.`;
}

/** The repository whose value is the highest, as a sentence for a chart's text alternative. */
function highest(
  noun: string,
  unit: string,
  rows: Array<{ label: string; value: number | null }>,
): string {
  const known = rows.filter(r => r.value !== null) as Array<{
    label: string;
    value: number;
  }>;
  if (!known.length) return `No repository has a ${noun} yet.`;
  const top = known.reduce((a, b) => (b.value > a.value ? b : a));
  return `${top.label} has the highest ${noun}, ${top.value}${unit}.`;
}

/** Repository facts: how pull requests flow, how builds go, and who the work depends on (ADR027, MET-REP-10, FE-VIS-9). */
export function RepositoryTab() {
  const api = useApi(decisionRecordsApiRef);
  const repos = usePaged(
    c => api.repositories({ cursor: c, limit: PAGE }),
    [api],
  );
  const [selected, setSelected] = useState('');
  const current = repos.items.find(r => r.name === selected) ?? repos.items[0];
  const ci = repos.items.map(r => ({
    label: r.name,
    value: r.insights.ci?.ciPassRatePercent ?? null,
  }));
  const commits = repos.items.map(r => ({
    label: r.name,
    value: r.insights.branches.commitsPerWeek,
  }));

  return (
    <Page>
      <DemoDataNotice />
      {repos.error && (
        <Notice kind="error">
          Could not load repository insights: {repos.error.message}
        </Notice>
      )}
      {!repos.loading && !repos.error && repos.items.length === 0 && (
        <Notice kind="info">
          No repository facts yet. They appear after the catalog module has read
          the repositories of your components.
        </Notice>
      )}
      {repos.items.length > 0 && (
        <>
          <Panel
            id="compare"
            title="Compare repositories"
            description="These charts compare the latest facts of each repository. They are not trends over time."
          >
            <BarChart
              id="repo-ci"
              title="CI pass rate by repository"
              summary={highest('CI pass rate', '%', ci)}
              itemLabel="Repository"
              valueLabel="Pass rate (%)"
              rows={ci}
            />
            <BarChart
              id="repo-commits"
              title="Commits per week by repository"
              summary={highest('commit rate', ' a week', commits)}
              itemLabel="Repository"
              valueLabel="Commits per week"
              rows={commits}
            />
            <Table
              caption="All repositories"
              columns={[
                'Repository',
                'Open pull requests',
                'Merged per week',
                'Stale branches',
                'Unmerged branches',
                'Bus factor',
              ]}
            >
              {repos.items.map(r => (
                <tr key={`${r.namespace}/${r.name}`}>
                  <Td>{r.name}</Td>
                  <Td numeric>{r.insights.pullRequests.openPullRequests}</Td>
                  <Td numeric>{r.insights.pullRequests.mergedPerWeek}</Td>
                  <Td numeric>{r.insights.branches.staleBranchCount}</Td>
                  <Td numeric>{r.insights.branches.unmergedBranchCount}</Td>
                  <Td numeric>{num(r.insights.ownership.busFactor ?? null)}</Td>
                </tr>
              ))}
            </Table>
            {repos.more && (
              <button
                type="button"
                onClick={repos.more}
                style={{ minHeight: 44, minWidth: 44, marginTop: 12 }}
              >
                Show more
              </button>
            )}
          </Panel>

          {current && (
            <Panel
              id="one"
              title="One repository"
              description="How pull requests flow, who the work depends on, and which files change most."
            >
              <label style={{ display: 'block', marginBottom: 12 }}>
                Repository{' '}
                <select
                  value={current.name}
                  onChange={e => setSelected(e.target.value)}
                  style={{ minHeight: 44 }}
                >
                  {repos.items.map(r => (
                    <option key={`${r.namespace}/${r.name}`} value={r.name}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </label>
              <StackedBar
                id="lead-time"
                title="Pull request lead time"
                summary={`The median lead time of ${current.name}, split into waiting for a first review, review and waiting to merge.`}
                unit="hours"
                segments={leadTime(current)}
              />
              <Gauge
                id="bus-factor"
                title="Bus factor"
                summary={`The bus factor of ${current.name}: the fewest people who wrote half of the commits.`}
                label="Bus factor"
                value={current.insights.ownership.busFactor ?? null}
                max={BUS_FACTOR_MAX}
                meaning={busFactorMeaning(current)}
              />
              {current.insights.hotspots?.length ? (
                <Heatmap
                  id="hotspots"
                  title="Hotspots"
                  summary={`The files of ${current.name} that change most, ranked by changes times size.`}
                  itemLabel="File"
                  valueLabel="Changes times size"
                  rows={current.insights.hotspots.map(h => ({
                    label: h.path,
                    value: h.changes * h.bytes,
                  }))}
                />
              ) : (
                <p>No file changed in the newest commits of {current.name}.</p>
              )}
              <p>
                File size stands in for complexity. A real measure of complexity
                needs a code analysis tool.
              </p>
            </Panel>
          )}
        </>
      )}
    </Page>
  );
}
