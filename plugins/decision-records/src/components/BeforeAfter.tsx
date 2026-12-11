import { useApi } from '@backstage/core-plugin-api';
import { decisionRecordsApiRef } from '../api/DecisionRecordsClient';
import type { RepositoryFacts } from '../api/types';
import { compare, type Comparison } from './comparison';
import { Notice, Table, Td } from './ui';
import { useAsync } from './useAsync';

/** How many repositories are compared before "and N more" (FE-BA-1, ADR011). */
const SHOWN = 5;

/** The caution of MET-BA-3 when the backend sends none. */
const CAUTION =
  'This shows what changed around the decision. It does not show that the decision caused the change. A repository shared by several components or decisions covers all of them.';

/** A repository to compare: its name as the figures are keyed, and how to show it. */
export interface Subject {
  /** the component whose name keys the repository facts */
  name: string;
  key: string;
}

type Loaded = {
  subject: Subject;
  result: Comparison | { error: true };
};

const hasError = (r: Loaded['result']): r is { error: true } => 'error' in r;

const number = (n?: number) =>
  n === undefined ? 'not enough data' : String(n);

/**
 * What changed in a repository's pull requests in the weeks before and after a decision (FE-BA-1, MET-BA-1 to MET-BA-3).
 * It reads each repository's weekly figures and shows the comparison as a table and as a sentence.
 */
export function BeforeAfter(props: { subjects: Subject[]; decidedOn: string }) {
  const api = useApi(decisionRecordsApiRef);
  const about = useAsync(() => api.about(), [api]).value;
  const shown = props.subjects.slice(0, SHOWN);
  const key = shown.map(s => s.name).join('|');
  const found = useAsync(
    () =>
      Promise.all(
        shown.map(
          (subject): Promise<Loaded> =>
            api.repository(subject.name).then(
              (facts: RepositoryFacts) => ({
                subject,
                result: compare(
                  facts.insights.pullRequests.weekly,
                  props.decidedOn,
                  new Date(),
                ),
              }),
              () => ({ subject, result: { error: true as const } }),
            ),
        ),
      ),
    // the repositories are identified by their joined names
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [api, key, props.decidedOn],
  );
  const rows = found.value;
  if (!shown.length) return null;
  return (
    <div>
      <h3 id="before-after-h" style={{ margin: '16px 0 4px' }}>
        Before and after
      </h3>
      <Notice kind="info">{about?.pageNotes?.beforeAfter ?? CAUTION}</Notice>
      {rows && (
        <>
          <Table
            caption="Pull requests before and after the decision"
            columns={[
              'Repository',
              'Weeks compared',
              'Merged a week before',
              'Merged a week after',
              'Median hours to merge before',
              'Median hours to merge after',
            ]}
          >
            {rows.map(({ subject, result }) => (
              <tr key={subject.name}>
                <Td>{subject.key}</Td>
                {hasError(result) || !result.enough ? (
                  <td colSpan={5} style={{ padding: 8 }}>
                    {hasError(result)
                      ? 'The figures for this repository are not available.'
                      : result.sentence}
                  </td>
                ) : (
                  <>
                    <Td numeric>{result.weeks}</Td>
                    <Td numeric>{number(result.before.merged)}</Td>
                    <Td numeric>{number(result.after.merged)}</Td>
                    <Td numeric>{number(result.before.hours)}</Td>
                    <Td numeric>{number(result.after.hours)}</Td>
                  </>
                )}
              </tr>
            ))}
          </Table>
          <ul>
            {rows.map(({ subject, result }) => (
              <li key={subject.name}>
                <strong>{subject.key}</strong>:{' '}
                {hasError(result)
                  ? 'The figures for this repository are not available.'
                  : result.sentence}
              </li>
            ))}
          </ul>
        </>
      )}
      {props.subjects.length > SHOWN && (
        <p>{`and ${props.subjects.length - SHOWN} more repositories`}</p>
      )}
    </div>
  );
}
