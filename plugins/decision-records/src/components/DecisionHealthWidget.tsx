import { useApi } from '@backstage/core-plugin-api';
import { Link } from 'react-router-dom';
import { decisionRecordsApiRef } from '../api/DecisionRecordsClient';
import { useAsync } from './useAsync';
import { Kpis, Notice, num, pct } from './ui';

/** Home page widget: the headline decision figures. */
export function DecisionHealthWidget() {
  const api = useApi(decisionRecordsApiRef);
  const data = useAsync(() => api.dashboard(), [api]);
  const k = data.value?.kpis;
  return (
    <div>
      {data.error && (
        <Notice kind="error">
          Could not load decision figures: {data.error.message}
        </Notice>
      )}
      {k && (
        <Kpis
          items={[
            { label: 'Decision records', value: String(k.records) },
            { label: 'Average health', value: num(k.averageHealth) },
            {
              label: 'Open proposals',
              value: String(k.openProposals),
              hint: `${k.staleProposals} stale`,
            },
            { label: 'Components with a decision', value: pct(k.coverage) },
          ]}
        />
      )}
      <p>
        <Link to="/decisions/dashboard">Open the dashboard</Link>
      </p>
    </div>
  );
}
