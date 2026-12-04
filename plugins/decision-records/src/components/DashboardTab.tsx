import { DemoDataNotice } from './DemoDataNotice';
import { useApi } from '@backstage/core-plugin-api';
import { useState } from 'react';
import { useFindingInfo } from './findings';
import type { FindingText } from '../api/types';
import { useAsync } from './useAsync';
import { decisionRecordsApiRef } from '../api/DecisionRecordsClient';
import {
  BarTable,
  Kpis,
  Notice,
  Panel,
  Table,
  Td,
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
          <Panel id="status" title="Status distribution">
            <BarTable
              caption="Records by status category"
              label="Status"
              rows={(
                Object.entries(data.value.statusByCategory) as Array<
                  [string, number]
                >
              ).map(([k, v]) => ({ label: CATEGORY_LABEL[k] ?? k, value: v }))}
            />
          </Panel>
          <Panel id="monthly" title="Records created per month">
            {data.value.monthly.length ? (
              <Table
                caption="New ADRs and RFCs per month"
                columns={['Month', 'ADRs', 'RFCs']}
              >
                {data.value.monthly.map(m => (
                  <tr key={m.month}>
                    <Td>{m.month}</Td>
                    <Td numeric>{m.adr}</Td>
                    <Td numeric>{m.rfc}</Td>
                  </tr>
                ))}
              </Table>
            ) : (
              <Notice kind="info">No dated records yet.</Notice>
            )}
          </Panel>
          {data.value.children.length > 0 && (
            <Panel id="children" title="Sub-organisations">
              <Table
                caption="Records and coverage per sub-organisation"
                columns={[
                  'Organisation',
                  'Records',
                  'Coverage',
                  'Average health',
                ]}
              >
                {data.value.children.map(c => (
                  <tr key={c.unit}>
                    <Td>
                      <button
                        type="button"
                        onClick={() => setUnit(c.unit)}
                        style={{ minHeight: 44, minWidth: 44 }}
                      >
                        {c.unit}
                      </button>
                    </Td>
                    <Td numeric>{c.records}</Td>
                    <Td numeric>{pct(c.coverage)}</Td>
                    <Td numeric>{num(c.averageHealth)}</Td>
                  </tr>
                ))}
              </Table>
            </Panel>
          )}
          {Object.keys(data.value.issues).length > 0 && (
            <Panel
              id="issues"
              title="Most common findings"
              description="What lowers health scores across these records."
            >
              <BarTable
                caption="Findings"
                label="Finding"
                rows={topFindings.map(f => ({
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
