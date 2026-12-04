import { useApi } from '@backstage/core-plugin-api';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAsync } from './useAsync';
import { decisionRecordsApiRef } from '../api/DecisionRecordsClient';
import type { HostUsage } from '@gautampachnanda101/plugin-decision-records-common';
import type { HealthPage } from '../api/types';
import { entityPath } from './entityLink';
import { DemoDataNotice } from './DemoDataNotice';
import { Notice, Panel, Table, Td, UnitSelect, Page } from './ui';

const PAGE = 25;

const LOW_LIMIT_PERCENT = 10;

function limitText(r: HostUsage['rateLimit']): string {
  if (!r) return 'Not reported';
  const text = `${r.remaining} of ${r.limit}, resets ${new Date(
    r.resetAt,
  ).toUTCString()}`;
  return r.remaining * 100 < r.limit * LOW_LIMIT_PERCENT
    ? `Nearly used up: ${text}`
    : text;
}

/** Records ranked by health, worst first, loaded a page at a time (ADR011). */
export function HealthTab() {
  const api = useApi(decisionRecordsApiRef);
  const [unit, setUnit] = useState('');
  const [pages, setPages] = useState<HealthPage[]>([]);
  const [cursor, setCursor] = useState<string | undefined>();
  const [error, setError] = useState<Error>();
  const [loading, setLoading] = useState(true);
  const units = useAsync(() => api.orgUnits(), [api]);
  const scoring = useAsync(() => api.scoring(), [api]);
  const usage = useAsync(() => api.scmUsage(), [api]);

  useEffect(() => {
    setPages([]);
    setCursor(undefined);
  }, [unit]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .healthPage({ unit: unit || undefined, cursor, limit: PAGE })
      .then(
        p =>
          !cancelled &&
          (setPages(prev => (cursor ? [...prev, p] : [p])),
          setError(undefined)),
      )
      .catch(e => !cancelled && setError(e))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [api, unit, cursor]);

  const items = pages.flatMap(p => p.items);
  const last = pages[pages.length - 1];

  return (
    <Page>
      <DemoDataNotice />
      <UnitSelect units={units.value ?? []} value={unit} onChange={setUnit} />
      {error && (
        <Notice kind="error">Could not load health: {error.message}</Notice>
      )}
      <Panel
        id="health"
        title="Records that need attention"
        description="Lowest health first. Open a record to see exactly which checks failed."
      >
        {items.length > 0 && (
          <Table
            caption={`Showing ${items.length} of ${last.total} records`}
            columns={['Record', 'Kind', 'Health', 'What is wrong']}
          >
            {items.map(i => (
              <tr key={i.ref}>
                <Td>
                  <Link to={entityPath(i.ref)}>{i.title}</Link>
                </Td>
                <Td>{i.kind}</Td>
                <Td numeric>{i.health.score}</Td>
                <Td>
                  {i.health.checks
                    .filter(c => !c.passed)
                    .map(c => c.label)
                    .join('; ') || 'Nothing'}
                </Td>
              </tr>
            ))}
          </Table>
        )}
        {!loading && !error && items.length === 0 && (
          <Notice kind="info">No records match.</Notice>
        )}
        {loading && <Notice kind="info">Loading records…</Notice>}
        {last?.nextCursor && !loading && (
          <button
            type="button"
            onClick={() => setCursor(last.nextCursor)}
            style={{ minHeight: 44, minWidth: 44, marginTop: 12 }}
          >
            Show more
          </button>
        )}
      </Panel>
      <Panel
        id="scoring"
        title="How health is scored"
        description={`Every record starts at ${
          scoring.value?.total ?? 100
        }. Each failed check takes points off, up to the amount shown. The weights are set in configuration.`}
      >
        {scoring.error && (
          <Notice kind="info">
            The scoring rules are not available: {scoring.error.message}
          </Notice>
        )}
        {scoring.value && scoring.value.items.length > 0 && (
          <Table
            caption="Health checks and the most points each can take off"
            columns={['Check', 'What it looks at', 'Most points lost']}
          >
            {scoring.value.items.map(i => (
              <tr key={i.id}>
                <Td>{i.label}</Td>
                <Td>{i.description}</Td>
                <Td numeric>{i.maxPoints}</Td>
              </tr>
            ))}
          </Table>
        )}
      </Panel>
      <Panel
        id="scm-usage"
        title="Source control API usage"
        description={`Calls Backstage made to GitHub since it started${
          usage.value?.updatedAt
            ? `, last reported ${new Date(usage.value.updatedAt).toUTCString()}`
            : ''
        }. A limit under ${LOW_LIMIT_PERCENT}% left is marked as nearly used up.`}
      >
        {usage.error && (
          <Notice kind="info">
            The API usage is not available: {usage.error.message}
          </Notice>
        )}
        {usage.value && usage.value.hosts.length === 0 && (
          <Notice kind="info">
            No source control calls reported yet. The demo reads local folders
            and makes none; real calls appear after the next scan.
          </Notice>
        )}
        {usage.value && usage.value.hosts.length > 0 && (
          <Table
            caption="Source control API usage by host"
            columns={[
              'Host',
              'Calls',
              'Failed',
              'Retries',
              'Rate limited',
              'Circuit',
              'Limit left',
            ]}
          >
            {usage.value.hosts.map(h => (
              <tr key={h.host}>
                <Td>{h.host}</Td>
                <Td numeric>{h.requests}</Td>
                <Td numeric>{h.failures}</Td>
                <Td numeric>{h.retries}</Td>
                <Td numeric>{h.rateLimited}</Td>
                <Td>{h.circuitOpen ? 'Paused (circuit open)' : 'Closed'}</Td>
                <Td>{limitText(h.rateLimit)}</Td>
              </tr>
            ))}
          </Table>
        )}
      </Panel>
    </Page>
  );
}
