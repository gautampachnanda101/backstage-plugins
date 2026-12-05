import { DemoDataNotice } from './DemoDataNotice';
import { useApi } from '@backstage/core-plugin-api';
import { useState } from 'react';
import { useAsync } from './useAsync';
import { BarChart, countSummary } from './charts';
import { decisionRecordsApiRef } from '../api/DecisionRecordsClient';
import {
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

function MixChart(props: {
  id: string;
  title: string;
  item: string;
  mix: Record<string, number>;
}) {
  const rows = Object.entries(props.mix).map(([label, value]) => ({
    label,
    value,
  }));
  return (
    <BarChart
      id={props.id}
      title={props.title}
      summary={countSummary('records', rows)}
      itemLabel={props.item}
      valueLabel="Records"
      rows={rows}
    />
  );
}

export function AdoptionTab() {
  const api = useApi(decisionRecordsApiRef);
  const [unit, setUnit] = useState('');
  const units = useAsync(() => api.orgUnits(), [api]);
  const data = useAsync(() => api.adoption(unit || undefined), [api, unit]);
  const nameOf = (id: string) =>
    units.value?.find(u => u.id === id)?.name ?? id;

  return (
    <Page>
      <DemoDataNotice />
      <UnitSelect units={units.value ?? []} value={unit} onChange={setUnit} />
      {data.error && (
        <Notice kind="error">
          Could not load adoption: {data.error.message}
        </Notice>
      )}
      {data.loading && <Notice kind="info">Loading adoption…</Notice>}
      {data.value && (
        <>
          <Panel
            id="coverage"
            title="Coverage"
            description="How much of what this organisation owns has a recorded decision."
          >
            <Kpis
              items={[
                {
                  label: 'Components with a decision',
                  value: pct(data.value.kpis.coverage),
                  hint: `${data.value.kpis.componentsWithAdr} of ${data.value.kpis.componentsOwned}`,
                },
                {
                  label: 'Decision records',
                  value: String(data.value.kpis.records),
                },
                {
                  label: 'Median days to decision',
                  value: num(data.value.kpis.medianDaysToDecision),
                },
              ]}
            />
          </Panel>
          <Panel id="rows" title="By organisation">
            {data.value.rows.length ? (
              <Table
                caption="Adoption by sub-organisation"
                columns={[
                  'Organisation',
                  'Records',
                  'Coverage',
                  'Median days to decision',
                  'Comments per record',
                  'Merged without review',
                  'Average health',
                ]}
              >
                {data.value.rows.map(r => (
                  <tr key={r.unit}>
                    <Td>{nameOf(r.unit)}</Td>
                    <Td numeric>{r.records}</Td>
                    <Td numeric>{pct(r.coverage)}</Td>
                    <Td numeric>{num(r.medianDaysToDecision)}</Td>
                    <Td numeric>{num(r.commentsPerRecord)}</Td>
                    <Td numeric>{r.mergedWithoutReview}</Td>
                    <Td numeric>{num(r.averageHealth)}</Td>
                  </tr>
                ))}
              </Table>
            ) : (
              <Notice kind="info">
                This organisation has no sub-organisations.
              </Notice>
            )}
          </Panel>
          <Panel id="templates" title="Templates in use">
            <MixChart
              id="templates"
              title="Records per template"
              item="Template"
              mix={data.value.templateMix}
            />
          </Panel>
          <Panel id="lifecycles" title="Lifecycles in use">
            <MixChart
              id="lifecycles"
              title="Records per lifecycle"
              item="Lifecycle"
              mix={data.value.lifecycleMix}
            />
          </Panel>
          <Panel
            id="matrix"
            title="Links across organisations"
            description="Records that point at a record owned by another organisation."
          >
            {data.value.matrix.length ? (
              <Table
                caption="Cross-organisation links"
                columns={['From', 'To', 'Links']}
              >
                {data.value.matrix.map(m => (
                  <tr key={`${m.from}-${m.to}`}>
                    <Td>{nameOf(m.from)}</Td>
                    <Td>{nameOf(m.to)}</Td>
                    <Td numeric>{m.count}</Td>
                  </tr>
                ))}
              </Table>
            ) : (
              <Notice kind="info">
                No links cross organisation boundaries yet.
              </Notice>
            )}
          </Panel>
        </>
      )}
    </Page>
  );
}
