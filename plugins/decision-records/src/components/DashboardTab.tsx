import { AttentionSection } from './AttentionSection';
import { DemoDataNotice } from './DemoDataNotice';
import { useApi } from '@backstage/core-plugin-api';
import { useState } from 'react';
import { useFindingInfo } from './findings';
import type { FindingText } from '../api/types';
import { useAsync } from './useAsync';
import { BarChart, TrendLine, countSummary } from './charts';
import { decisionRecordsApiRef } from '../api/DecisionRecordsClient';
import {
  Kpis,
  Notice,
  Panel,
  DataTable,
  UnitSelect,
  num,
  pct,
  Page,
} from './ui';

const CATEGORY_LABEL: Record<string, string> = {
  open: 'Open (proposed, in review)',
  accepted: 'Accepted',
  rejected: 'Rejected',
  retired: 'Retired',
  superseded: 'Superseded',
};

function StatusChart(props: { byCategory: Record<string, number> }) {
  const rows = Object.entries(props.byCategory).map(([k, v]) => ({
    label: CATEGORY_LABEL[k] ?? k,
    value: v,
  }));
  return (
    <BarChart
      id="status"
      title="Records by status category"
      summary={countSummary('records', rows)}
      itemLabel="Status"
      valueLabel="Records"
      rows={rows}
    />
  );
}

function MonthlyChart(props: {
  monthly: Array<{ month: string; adr: number; rfc: number }>;
}) {
  const adrs = props.monthly.reduce((n, m) => n + m.adr, 0);
  const rfcs = props.monthly.reduce((n, m) => n + m.rfc, 0);
  const first = props.monthly[0].month;
  const last = props.monthly[props.monthly.length - 1].month;
  return (
    <TrendLine
      id="monthly"
      title="New ADRs and RFCs per month"
      summary={`From ${first} to ${last}, ${adrs} ADRs and ${rfcs} RFCs were created.`}
      xLabel="Month"
      series={[
        {
          label: 'ADRs',
          points: props.monthly.map(m => ({ x: m.month, y: m.adr })),
        },
        {
          label: 'RFCs',
          points: props.monthly.map(m => ({ x: m.month, y: m.rfc })),
        },
      ]}
    />
  );
}

/** The records line for the headline card: the running total by month, and what the latest month added, in words. Needs two months. */
function recordsTrend(
  monthly: Array<{ month: string; adr: number; rfc: number }>,
) {
  let total = 0;
  const values = monthly.map(m => (total += m.adr + m.rfc));
  const added = monthly.map(m => m.adr + m.rfc);
  const last = monthly.length - 1;
  let change = 'the same as';
  if (added[last] > added[last - 1]) change = 'more than';
  if (added[last] < added[last - 1]) change = 'fewer than';
  return {
    trend: {
      values,
      text: `${added[last]} new in ${monthly[last].month}, ${change} the month before`,
    },
  };
}

function FindingsChart(props: {
  findings: Array<{ label: string; value: number }>;
}) {
  return (
    <BarChart
      id="findings"
      title="Records affected by each finding"
      summary={countSummary('findings', props.findings)}
      itemLabel="Finding"
      valueLabel="Records"
      rows={props.findings}
    />
  );
}

export function DashboardTab() {
  const api = useApi(decisionRecordsApiRef);
  const [unit, setUnit] = useState('');
  const units = useAsync(() => api.orgUnits(), [api]);
  const data = useAsync(() => api.dashboard(unit || undefined), [api, unit]);

  const findingInfo = useFindingInfo();
  const topFindings = Object.entries(data.value?.issues ?? {})
    .sort(([, a], [, b]) => b - a)
    .slice(0, 8)
    .reduce<Array<{ info: FindingText; count: number }>>(
      (all, [code, count]) => {
        const info = findingInfo(code);
        const same = all.find(f => f.info.label === info.label);
        if (same) same.count += count;
        else all.push({ info, count });
        return all;
      },
      [],
    );

  return (
    <Page>
      <DemoDataNotice />
      <UnitSelect units={units.value ?? []} value={unit} onChange={setUnit} />
      {data.error && (
        <Notice kind="error">
          Could not load the dashboard: {data.error.message}
        </Notice>
      )}
      {data.loading && <Notice kind="info">Loading dashboard…</Notice>}
      {data.value && data.value.kpis.records === 0 && (
        <Notice kind="info">
          No decision records yet. The first read of your repositories can take
          a few minutes; this page fills in as it goes.
        </Notice>
      )}
      {data.value && (
        <>
          <Panel
            id="kpis"
            title="Key figures"
            description="Computed from decisions in git, updated every minute."
          >
            <Kpis
              items={[
                {
                  label: 'Decision records',
                  value: String(data.value.kpis.records),
                  ...(data.value.monthly.length > 1
                    ? recordsTrend(data.value.monthly)
                    : {}),
                },
                {
                  label: 'Average health',
                  value: num(data.value.kpis.averageHealth),
                  hint: 'out of 100',
                },
                {
                  label: 'Open proposals',
                  value: String(data.value.kpis.openProposals),
                  hint: `${data.value.kpis.staleProposals} stale`,
                },
                {
                  label: 'Components with a decision',
                  value: pct(data.value.kpis.coverage),
                  hint: `${data.value.kpis.componentsWithAdr} of ${data.value.kpis.componentsOwned}`,
                },
                {
                  label: 'Median days to decision',
                  value: num(data.value.kpis.medianDaysToDecision),
                },
                {
                  label: 'Merged without review',
                  value: String(data.value.kpis.mergedWithoutReview),
                },
                {
                  label: 'RFCs that led to an ADR',
                  value: pct(data.value.kpis.rfcToAdr),
                },
                {
                  label: 'Open decision pull requests',
                  value: String(data.value.git.openPrs),
                  hint: `${data.value.git.reviewComments} review comments`,
                },
              ]}
            />
          </Panel>
          <AttentionSection unit={unit || undefined} />
          <Panel id="status" title="Status distribution">
            <StatusChart byCategory={data.value.statusByCategory} />
          </Panel>
          <Panel id="monthly" title="Records created per month">
            {data.value.monthly.length ? (
              <MonthlyChart monthly={data.value.monthly} />
            ) : (
              <Notice kind="info">No dated records yet.</Notice>
            )}
          </Panel>
          {data.value.children.length > 0 && (
            <Panel id="children" title="Sub-organisations">
              <DataTable
                id="dashboard-orgs"
                caption="Records and coverage per sub-organisation"
                rows={data.value.children}
                rowKey={c => c.unit}
                columns={[
                  {
                    id: 'org',
                    label: 'Organisation',
                    value: c => c.unit,
                    render: c => (
                      <button
                        type="button"
                        onClick={() => setUnit(c.unit)}
                        style={{ minHeight: 44, minWidth: 44 }}
                      >
                        {c.unit}
                      </button>
                    ),
                  },
                  {
                    id: 'records',
                    label: 'Records',
                    numeric: true,
                    value: c => c.records,
                  },
                  {
                    id: 'coverage',
                    label: 'Coverage',
                    numeric: true,
                    value: c => Number(c.coverage),
                    render: c => pct(c.coverage),
                  },
                  {
                    id: 'health',
                    label: 'Average health',
                    numeric: true,
                    value: c => Number(c.averageHealth),
                    render: c => num(c.averageHealth),
                  },
                ]}
              />
            </Panel>
          )}
          {Object.keys(data.value.issues).length > 0 && (
            <Panel
              id="issues"
              title="Most common findings"
              description="What lowers health scores across these records."
            >
              <FindingsChart
                findings={topFindings.map(f => ({
                  label: f.info.label,
                  value: f.count,
                }))}
              />
              <h3>What these mean</h3>
              <dl>
                {topFindings.map(f => (
                  <div key={f.info.label}>
                    <dt style={{ fontWeight: 700 }}>{f.info.label}</dt>
                    <dd style={{ margin: '0 0 8px' }}>
                      {f.info.explanation} {f.info.fix}
                    </dd>
                  </div>
                ))}
              </dl>
            </Panel>
          )}
        </>
      )}
    </Page>
  );
}
