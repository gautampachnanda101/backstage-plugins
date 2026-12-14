import { useApi } from '@backstage/core-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import { entityPath } from './entityLink';
import { resolveSubjects } from './subjects';
import { useAsync } from './useAsync';
import { BeforeAfter } from './BeforeAfter';
import { Notice, Panel, SafeLink, Table, Td } from './ui';

/** How many repositories and components are listed before "and N more" (ADR011). */
const SHOWN = 10;

const label = (ref: string) => ref.slice(ref.lastIndexOf('/') + 1);

/**
 * What this record is about and the repositories behind it, from `decisionFor` (MET-SUB-1 to MET-SUB-6). Nothing is
 * scored: repository health belongs to Tech Insights, and a record with no subject shows nothing here.
 */
export function SubjectsPanel(props: {
  subjects: string[];
  /** the date of the decision, when the record is accepted: shows the before and after comparison (FE-BA-1) */
  decidedOn?: string;
}) {
  const catalog = useApi(catalogApiRef);
  const key = props.subjects.join('|');
  const found = useAsync(
    () =>
      props.subjects.length
        ? resolveSubjects(catalog, props.subjects)
        : Promise.resolve(undefined),
    // the subjects are identified by their joined refs
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [catalog, key],
  );
  if (!props.subjects.length) return null;
  const s = found.value;
  const repos = s?.repositories ?? [];
  return (
    <Panel
      id="subjects"
      title="What this decision is about"
      description="The services and repositories behind this record. Repository health is in Tech Insights; open a component to see it."
    >
      {found.error && (
        <Notice kind="error">
          Could not look up the repositories: {found.error.message}
        </Notice>
      )}
      <p style={{ margin: '0 0 12px' }}>
        <strong>Named by the record:</strong>{' '}
        {props.subjects.slice(0, SHOWN).map((r, i) => (
          <Fragment key={r}>
            {i > 0 && ', '}
            <Link to={entityPath(r)}>{label(r)}</Link>
          </Fragment>
        ))}
        {props.subjects.length > SHOWN &&
          ` and ${props.subjects.length - SHOWN} more`}
      </p>
      {s && repos.length > 0 && (
        <Table
          caption="Repositories behind this decision"
          columns={['Repository', 'Components', 'Scope']}
        >
          {repos.slice(0, SHOWN).map(r => {
            const shared =
              r.components.length > 1 || r.components.some(c => c.path);
            return (
              <tr key={r.key}>
                <Td>
                  <SafeLink href={r.url}>{r.key}</SafeLink>
                </Td>
                <Td>
                  {r.components.map((c, i) => (
                    <Fragment key={c.ref}>
                      {i > 0 && ', '}
                      <Link to={entityPath(c.ref)}>{c.name}</Link>
                      {c.path ? ` (${c.path})` : ''}
                    </Fragment>
                  ))}
                </Td>
                <Td>
                  {shared
                    ? `Shared by ${r.components.length} ${
                        r.components.length === 1 ? 'component' : 'components'
                      }: figures cover the whole repository`
                    : 'The whole repository'}
                </Td>
              </tr>
            );
          })}
        </Table>
      )}
      {s && props.decidedOn && repos.length > 0 && (
        <BeforeAfter
          decidedOn={props.decidedOn}
          subjects={repos.map(r => ({
            name: r.components[0].name,
            key: r.key,
          }))}
        />
      )}
      {s && repos.length > SHOWN && (
        <p>{`and ${repos.length - SHOWN} more repositories`}</p>
      )}
      {s && s.withoutRepository.length > 0 && (
        <Notice kind="info">
          No repository found for{' '}
          {s.withoutRepository
            .slice(0, SHOWN)
            .map(c => c.name)
            .join(', ')}
          {s.withoutRepository.length > SHOWN
            ? ` and ${s.withoutRepository.length - SHOWN} more`
            : ''}
          . Add the backstage.io/source-location annotation to the component.
        </Notice>
      )}
      {s && s.truncated && (
        <Notice kind="info">
          {`This decision covers ${s.componentCount} components. The first 200 were looked up.`}
        </Notice>
      )}
      {s && s.componentCount === 0 && (
        <Notice kind="info">
          None of the named entities is, or contains, a component.
        </Notice>
      )}
    </Panel>
  );
}
