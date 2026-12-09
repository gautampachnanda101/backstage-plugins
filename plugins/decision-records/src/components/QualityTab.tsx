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
  Table,
  Td,
  UnitSelect,
  pct,
  readable,
} from './ui';

const PAGE = 25;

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
        description="Records that are less than 80% complete, or have a blocking finding, do not follow their template."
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
          <Table
            caption="Compliance by template"
            columns={['Template', 'Records', 'Compliant', 'Compliance']}
          >
            {cs.byTemplate.map(t => (
              <tr key={t.template}>
                <Td>{t.template}</Td>
                <Td numeric>{t.total}</Td>
                <Td numeric>{t.compliant}</Td>
                <Td numeric>{pct(t.compliance)}</Td>
              </tr>
            ))}
          </Table>
        )}
        {compliance.items.length > 0 && (
          <Table
            caption="Records that do not follow their template"
            columns={[
              'Record',
              'Template',
              'Complete',
              'Missing',
              'What to do',
            ]}
          >
            {compliance.items.map(r => (
              <tr key={r.ref}>
                <Td>
                  <Link to={entityPath(r.ref)}>{r.title}</Link>
                </Td>
                <Td>{r.template}</Td>
                <Td numeric>{r.completeness}%</Td>
                <Td>{r.missingSections.join(', ') || 'Nothing'}</Td>
                <Td>
                  <Actions actions={r.actions} />
                </Td>
              </tr>
            ))}
          </Table>
        )}
        {cs && !compliance.loading && compliance.items.length === 0 && (
          <p>Every record follows its template.</p>
        )}
        <More onMore={compliance.more} />
      </Panel>

      <Panel
        id="sla"
        title="Review waits"
        description="Open decision pull requests against the review limits set for each organisation. Weekends do not count."
      >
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
          <Table
            caption="Open decision pull requests and how long they have waited"
            columns={['Pull request', 'Status', 'Waited', 'What to do']}
          >
            {sla.items.map(i => (
              <tr key={`${i.record}-${i.number}`}>
                <Td>
                  <a href={i.url} rel="noopener noreferrer">
                    #{i.number} {i.title}
                  </a>
                </Td>
                <Td>{STATUS[i.status]}</Td>
                <Td numeric>
                  {readable(i.elapsedHours)} of {readable(i.limitHours)}
                </Td>
                <Td>
                  {i.action ? <Actions actions={[i.action]} /> : 'Nothing'}
                </Td>
              </tr>
            ))}
          </Table>
        )}
        {ss && !sla.loading && sla.items.length === 0 && (
          <p>No open decision pull request.</p>
        )}
        <More onMore={sla.more} />
      </Panel>

      <Panel
        id="links"
        title="Links between records"
        description="How each record links to others and to the things it decides for. Problems are named: no links, not implemented, or a link that does not resolve."
      >
        {links.error && (
          <Notice kind="error">
            Could not load links: {links.error.message}
          </Notice>
        )}
        {links.items.length > 0 && (
          <Table
            caption="Links between records"
            columns={[
              'Record',
              'Kind',
              'Links out',
              'Links in',
              'Supersede chain',
              'Problems',
              'What to do',
            ]}
          >
            {links.items.map(r => (
              <tr key={r.ref}>
                <Td>
                  <Link to={entityPath(r.ref)}>{r.title}</Link>
                </Td>
                <Td>{r.kind}</Td>
                <Td numeric>
                  {Object.values(r.outbound).reduce((a, b) => a + b, 0)}
                </Td>
                <Td numeric>
                  {Object.values(r.inbound).reduce((a, b) => a + b, 0)}
                </Td>
                <Td numeric>{r.supersedeChain}</Td>
                <Td>{r.flags.map(f => FLAG[f]).join(', ') || 'None'}</Td>
                <Td>
                  <Actions actions={r.actions} />
                </Td>
              </tr>
            ))}
          </Table>
        )}
        {!links.loading && !links.error && links.items.length === 0 && (
          <p>There are no records yet.</p>
        )}
        <More onMore={links.more} />
      </Panel>

      <Panel
        id="impact"
        title="Impact"
        description="How useful and influential each decision has been, compared with others of the same kind. The score is an indicator to read together with the record, not a verdict. It adds up the points of the factors shown."
      >
        {impact.error && (
          <Notice kind="error">
            Could not load impact: {impact.error.message}
          </Notice>
        )}
        {impact.items.length > 0 && (
          <Table
            caption="Records ranked by impact"
            columns={['Record', 'Score', 'Compared with others', 'Why']}
          >
            {impact.items.map(r => (
              <tr key={r.ref}>
                <Td>
                  <Link to={entityPath(r.ref)}>{r.title}</Link>
                </Td>
                <Td numeric>{r.score}</Td>
                <Td>{BAND[r.band]}</Td>
                <Td>
                  <ul style={{ margin: 0, paddingLeft: 18 }}>
                    {r.factors.map(f => (
                      <li key={f.id}>
                        {f.label}: {f.points} of {f.maxPoints} points.{' '}
                        {f.detail}
                      </li>
                    ))}
                  </ul>
                </Td>
              </tr>
            ))}
          </Table>
        )}
        <More onMore={impact.more} />
      </Panel>
    </Page>
  );
}
