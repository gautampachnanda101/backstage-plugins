import { useApi } from '@backstage/core-plugin-api';
import {
  decisionRecordsApiRef,
  type RecordRef,
} from '../api/DecisionRecordsClient';
import type { Named } from '../api/types';
import { useAsync } from './useAsync';
import { Kpis, Notice, Panel, Table, Td, num } from './ui';

const who = (p: Named) => p.name ?? p.label;

/** Who reviewed and commented on a record, with the same figures as a table (MET-ENG-8, CNV-A11Y-9). */
export function EngagementPanel(props: { recordRef: RecordRef }) {
  const { kind, namespace, name } = props.recordRef;
  const api = useApi(decisionRecordsApiRef);
  const data = useAsync(
    () => api.recordEngagement({ kind, namespace, name }),
    [api, kind, namespace, name],
  );
  const e = data.value;
  const hidden = e?.pullRequests.some(p =>
    [...p.reviewers, ...p.commenters].some(x => x.label !== undefined),
  );
  return (
    <Panel
      id="engagement"
      title="Engagement"
      description="Who reviewed and commented on the pull requests that touched this record."
    >
      {data.error && (
        <Notice kind="info">
          Engagement is not available: {data.error.message}
        </Notice>
      )}
      {e && (
        <>
          <Kpis
            items={[
              { label: 'Comments', value: num(e.comments) },
              { label: 'Reviewers', value: num(e.reviewers) },
              { label: 'Approvals', value: num(e.approvals) },
              { label: 'Participants', value: num(e.participants) },
              {
                label: 'Hours to first review',
                value: num(e.hoursToFirstReview ?? null),
              },
              { label: 'Unresolved threads', value: num(e.unresolvedThreads) },
            ]}
          />
          {hidden && (
            <Notice kind="info">
              Names are hidden. Set decisionRecords.privacy.showLogins to true
              to show GitHub logins for people who are not in the catalog.
            </Notice>
          )}
          {e.pullRequests.length === 0 ? (
            <p>No pull request has touched this record yet.</p>
          ) : (
            <Table
              caption="People who took part, by pull request"
              columns={['Pull request', 'Reviewers', 'Commenters']}
            >
              {e.pullRequests.map(p => (
                <tr key={p.number}>
                  <Td>
                    <a href={p.url} rel="noopener noreferrer">
                      #{p.number} {p.title}
                    </a>
                  </Td>
                  <Td>
                    {p.reviewers.length === 0 ? (
                      'No one yet'
                    ) : (
                      <ul style={{ margin: 0, paddingLeft: 18 }}>
                        {p.reviewers.map(r => (
                          <li key={who(r)}>
                            <span>{who(r)}</span>
                            {' — '}
                            <span>{r.approved ? 'Approved' : 'Reviewed'}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Td>
                  <Td>
                    {p.commenters.length === 0 ? (
                      'No one yet'
                    ) : (
                      <ul style={{ margin: 0, paddingLeft: 18 }}>
                        {p.commenters.map(c => (
                          <li key={who(c)}>
                            <span>{who(c)}</span>
                            {': '}
                            {c.reviewComments + c.conversationComments} comments
                          </li>
                        ))}
                      </ul>
                    )}
                  </Td>
                </tr>
              ))}
            </Table>
          )}
        </>
      )}
    </Panel>
  );
}
