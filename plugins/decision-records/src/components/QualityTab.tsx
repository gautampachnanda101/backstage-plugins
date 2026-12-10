import { useApi } from '@backstage/core-plugin-api';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { decisionRecordsApiRef } from '../api/DecisionRecordsClient';
import type { Action, ImpactRow, SlaStatus } from '../api/types';
import { BarChart, countSummary } from './charts';
import { DemoDataNotice } from './DemoDataNotice';
import { entityPath } from './entityLink';
import { useAsync } from './useAsync';
import { usePaged } from './usePaged';
import {
  Notice,
  Page,
  Panel,
  DataTable,
  UnitSelect,
  pct,
  readable,
} from './ui';

const PAGE = 25;
const sum = (n: Record<string, number>) =>
  Object.values(n).reduce((a, b) => a + b, 0);

const STATUS: Record<SlaStatus, string> = {
  ok: '✓ On time',
  'at-risk': '⚠ At risk',
  breached: '✗ Breached',
};
const FLAG = {
  orphan: 'No links',
  unimplemented: 'Not implemented',
  broken: 'Broken link',
} as const;
const BAND: Record<ImpactRow['band'], string> = {
  high: 'High',
  typical: 'Typical',
  low: 'Low',
  'not-enough-data': 'Not enough data',
};

function Actions(props: { actions: Action[] }) {
  return (
    <ul style={{ margin: 0, paddingLeft: 18 }}>
      {props.actions.map(a => (
        <li key={`${a.code}-${a.detail}`}>
          {a.link ? (
            <a href={a.link} rel="noopener noreferrer">
              {a.label}
            </a>
          ) : (
            <strong>{a.label}</strong>
          )}
          : {a.detail}
        </li>
      ))}
    </ul>
  );
}

function More(props: { onMore?: () => void }) {
  return props.onMore ? (
    <button
      type="button"
      onClick={props.onMore}
      style={{ minHeight: 44, minWidth: 44, marginTop: 12 }}
    >
      Show more
    </button>
  ) : null;
}

/** Whether records follow their template, how long reviews wait, how records link, and their impact (MET-CMP-4, MET-SLA-5, MET-LNK-5, MET-IMP-5). */
export function QualityTab() {
  const api = useApi(decisionRecordsApiRef);
  const [unit, setUnit] = useState('');
  const u = unit || undefined;
  const units = useAsync(() => api.orgUnits(), [api]);
  const notes = useAsync(() => api.about(), [api]).value?.pageNotes;
  const compliance = usePaged(
    c => api.compliance({ unit: u, cursor: c, limit: PAGE }),
    [api, u],
  );
  const sla = usePaged(
    c => api.sla({ unit: u, cursor: c, limit: PAGE }),
    [api, u],
  );
  const links = usePaged(
    c => api.links({ unit: u, cursor: c, limit: PAGE }),
    [api, u],
  );
  const impact = usePaged(
    c => api.impact({ unit: u, cursor: c, limit: PAGE }),
    [api, u],
  );
  const cs = compliance.first?.summary;
  const ss = sla.first?.summary;
  const counts = ss
    ? (['ok', 'at-risk', 'breached'] as const).map(s => ({
        label: STATUS[s].slice(2),
        value: ss.counts[s],
      }))
    : [];

  return (
    <Page>
      <DemoDataNotice />
      <UnitSelect units={units.value ?? []} value={unit} onChange={setUnit} />

      <Panel
        id="compliance"
        title="Template compliance"
        description={notes?.compliance}
      >
        {compliance.error && (
          <Notice kind="error">
            Could not load compliance: {compliance.error.message}
          </Notice>
        )}
        {cs && (
          <p>
            {cs.compliance === null
              ? 'There are no records to check yet.'
              : `${cs.compliant} of ${cs.total} records follow their template (${cs.compliance}%).`}
          </p>
        )}
        {cs && cs.byTemplate.length > 0 && (
          <DataTable
            id="compliance-by-template"
            caption="Compliance by template"
            rows={cs.byTemplate}
            rowKey={t => t.template}
            columns={[
              { id: 'template', label: 'Template', value: t => t.template },
              {
                id: 'total',
                label: 'Records',
                numeric: true,
                value: t => t.total,
              },
              {
                id: 'ok',
                label: 'Compliant',
                numeric: true,
                value: t => t.compliant,
              },
              {
                id: 'pct',
                label: 'Compliance',
                numeric: true,
                value: t => t.compliant / Math.max(t.total, 1),
                render: t => pct(t.compliance),
              },
            ]}
          />
        )}
        {compliance.items.length > 0 && (
          <DataTable
            id="non-compliant"
            caption="Records that do not follow their template"
            rows={compliance.items}
            rowKey={r => r.ref}
            more={!!compliance.more}
            columns={[
              {
                id: 'record',
                label: 'Record',
                value: r => r.title,
                render: r => <Link to={entityPath(r.ref)}>{r.title}</Link>,
              },
              { id: 'template', label: 'Template', value: r => r.template },
              {
                id: 'complete',
                label: 'Complete',
                numeric: true,
                value: r => r.completeness,
                render: r => `${r.completeness}%`,
              },
              {
                id: 'missing',
                label: 'Missing',
                value: r => r.missingSections.join(', ') || 'Nothing',
              },
              {
                id: 'todo',
                label: 'What to do',
                value: r =>
                  r.actions.map(a => `${a.label} ${a.detail}`).join(' '),
                render: r => <Actions actions={r.actions} />,
              },
            ]}
          />
        )}
        {cs && !compliance.loading && compliance.items.length === 0 && (
          <p>Every record follows its template.</p>
        )}
        <More onMore={compliance.more} />
      </Panel>

      <Panel id="sla" title="Review waits" description={notes?.sla}>
        {sla.error && (
          <Notice kind="error">
            Could not load review waits: {sla.error.message}
          </Notice>
        )}
        {ss && (
          <p>
            {ss.compliance === null
              ? 'No review has been decided yet, so there is no on-time figure.'
              : `${ss.compliance}% of reviews were on time.`}{' '}
            Open now: {ss.counts.ok} on time, {ss.counts['at-risk']} at risk,{' '}
            {ss.counts.breached} breached.
          </p>
        )}
        {counts.length > 0 && (
          <BarChart
            id="sla-status"
            title="Open pull requests by status"
            summary={countSummary('open pull requests', counts)}
            itemLabel="Status"
            valueLabel="Pull requests"
            rows={counts}
          />
        )}
        {sla.items.length > 0 && (
          <DataTable
            id="review-waits"
            caption="Open decision pull requests and how long they have waited"
            rows={sla.items}
            rowKey={i => `${i.record}-${i.number}`}
            more={!!sla.more}
            columns={[
              {
                id: 'pr',
                label: 'Pull request',
                value: i => `#${i.number} ${i.title}`,
                render: i => (
                  <a href={i.url} rel="noopener noreferrer">
                    #{i.number} {i.title}
                  </a>
                ),
              },
              { id: 'status', label: 'Status', value: i => STATUS[i.status] },
              {
                id: 'waited',
                label: 'Waited',
                numeric: true,
                value: i => i.elapsedHours,
                render: i =>
                  `${readable(i.elapsedHours)} of ${readable(i.limitHours)}`,
              },
              {
                id: 'todo',
                label: 'What to do',
                value: i =>
                  i.action ? `${i.action.label} ${i.action.detail}` : 'Nothing',
                render: i =>
                  i.action ? <Actions actions={[i.action]} /> : 'Nothing',
              },
            ]}
          />
        )}
        {ss && !sla.loading && sla.items.length === 0 && (
          <p>No open decision pull request.</p>
        )}
        <More onMore={sla.more} />
      </Panel>

      <Panel
        id="links"
        title="Links between records"
        description={notes?.links}
      >
        {links.error && (
          <Notice kind="error">
            Could not load links: {links.error.message}
          </Notice>
        )}
        {links.items.length > 0 && (
          <DataTable
            id="links"
            caption="Links between records"
            rows={links.items}
            rowKey={r => r.ref}
            more={!!links.more}
            columns={[
              {
                id: 'record',
                label: 'Record',
                value: r => r.title,
                render: r => <Link to={entityPath(r.ref)}>{r.title}</Link>,
              },
              { id: 'kind', label: 'Kind', value: r => r.kind },
              {
                id: 'out',
                label: 'Links out',
                numeric: true,
                value: r => sum(r.outbound),
              },
              {
                id: 'in',
                label: 'Links in',
                numeric: true,
                value: r => sum(r.inbound),
              },
              {
                id: 'chain',
                label: 'Supersede chain',
                numeric: true,
                value: r => r.supersedeChain,
              },
              {
                id: 'problems',
                label: 'Problems',
                value: r => r.flags.map(f => FLAG[f]).join(', ') || 'None',
              },
              {
                id: 'todo',
                label: 'What to do',
                value: r =>
                  r.actions.map(a => `${a.label} ${a.detail}`).join(' '),
                render: r => <Actions actions={r.actions} />,
              },
            ]}
          />
        )}
        {!links.loading && !links.error && links.items.length === 0 && (
          <p>There are no records yet.</p>
        )}
        <More onMore={links.more} />
      </Panel>

      <Panel id="impact" title="Impact" description={notes?.impact}>
        {impact.error && (
          <Notice kind="error">
            Could not load impact: {impact.error.message}
          </Notice>
        )}
        {impact.items.length > 0 && (
          <DataTable
            id="impact"
            caption="Records ranked by impact"
            rows={impact.items}
            rowKey={r => r.ref}
            more={!!impact.more}
            columns={[
              {
                id: 'record',
                label: 'Record',
                value: r => r.title,
                render: r => <Link to={entityPath(r.ref)}>{r.title}</Link>,
              },
              {
                id: 'score',
                label: 'Score',
                numeric: true,
                value: r => r.score,
              },
              {
                id: 'band',
                label: 'Compared with others',
                value: r => BAND[r.band],
              },
              {
                id: 'why',
                label: 'Why',
                value: r =>
                  r.factors.map(f => `${f.label} ${f.detail}`).join(' '),
                render: r => (
                  <ul style={{ margin: 0, paddingLeft: 18 }}>
                    {r.factors.map(f => (
                      <li key={f.id}>
                        {f.label}: {f.points} of {f.maxPoints} points.{' '}
                        {f.detail}
                      </li>
                    ))}
                  </ul>
                ),
              },
            ]}
          />
        )}
        <More onMore={impact.more} />
      </Panel>
    </Page>
  );
}
