import { useFindingInfo } from './findings';
import { useApi } from '@backstage/core-plugin-api';
import { stringifyEntityRef } from '@backstage/catalog-model';
import { useEntity } from '@backstage/plugin-catalog-react';
import { Fragment } from 'react';
import { useAsync } from './useAsync';
import { declaredFile, DeclaredNotice } from './declaredRecord';
import { decisionRecordsApiRef } from '../api/DecisionRecordsClient';
import { entityPath } from './entityLink';
import { EngagementPanel } from './EngagementPanel';
import { LinksPanel } from './LinksPanel';
import { PublishPanel } from './PublishPanel';
import { LifecycleTimeline } from './LifecycleTimeline';
import { Markdown } from './Markdown';
import { SubjectsPanel } from './SubjectsPanel';
import { statusLabel } from './statusLabel';
import { Notice, Panel, SafeLink, StatusPill, Table, Td, TextLink } from './ui';

type Spec = Record<string, unknown> & {
  status?: string;
  statusCategory?: string;
  number?: number;
  owner?: string;
  org?: string;
  template?: string;
  date?: string;
  reviewBy?: string;
  completeness?: number;
  warnings?: Array<{ code: string; message: string }>;
  activity?: {
    commitCount: number;
    firstCommitAt?: string;
    lastCommitAt?: string;
    prs: Array<{
      number: number;
      url: string;
      state: string;
      title: string;
      mergedAt?: string;
      commentCount: number;
      approvals: number;
    }>;
  };
};

function groupByType(
  relations: Array<{ type: string; targetRef: string }>,
): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const r of relations) (out[r.type] ??= []).push(r.targetRef);
  return out;
}

const refLabel = (ref: string) => ref.slice(ref.lastIndexOf('/') + 1);

const day = (iso: string) => iso.slice(0, 10);

/**
 * When the decision was made. The record's own date wins; without one, git says: the merge of the latest merged
 * pull request that touched the file, else the first commit. A proposal has no decision yet.
 */
function decidedOn(spec: Spec): { when: string; source: string } | undefined {
  if (spec.date) return { when: spec.date, source: 'from the record' };
  const merged = (spec.activity?.prs ?? [])
    .filter(p => p.mergedAt)
    .sort((a, b) => b.mergedAt!.localeCompare(a.mergedAt!))[0];
  if (merged)
    return {
      when: day(merged.mergedAt!),
      source: `when pull request #${merged.number} merged`,
    };
  if (spec.activity?.firstCommitAt)
    return {
      when: day(spec.activity.firstCommitAt),
      source: 'first commit in git',
    };
  return undefined;
}

function decidedText(
  decided: ReturnType<typeof decidedOn>,
  category: string | undefined,
): string {
  if (decided) return `${decided.when} (${decided.source})`;
  if (category === 'open') return 'not decided yet';
  return 'not recorded (no date in the record, and git shows no merged pull request or commit)';
}

/** What git says, shown beside the decision date so people can judge it themselves. */
function gitFacts(spec: Spec): Array<[string, string]> {
  const a = spec.activity;
  const merged = (a?.prs ?? []).filter(p => p.mergedAt);
  const byNewest = merged.sort((x, y) =>
    y.mergedAt!.localeCompare(x.mergedAt!),
  );
  const latest = byNewest[0];
  const reviewed = byNewest.filter(p => p.approvals > 0);
  return [
    ...(a?.firstCommitAt
      ? [['First commit in git', day(a.firstCommitAt)] as [string, string]]
      : []),
    ...(reviewed.length
      ? [
          [
            'Last reviewed in git',
            `#${reviewed[0].number} on ${day(reviewed[0].mergedAt!)} (${
              reviewed[0].approvals
            } approval${reviewed[0].approvals === 1 ? '' : 's'}; ${
              reviewed.length
            } reviewed merge${reviewed.length === 1 ? '' : 's'} in all)`,
          ] as [string, string],
        ]
      : []),
    ...(latest
      ? [
          [
            'Latest merged pull request',
            `#${latest.number} on ${day(latest.mergedAt!)}`,
          ] as [string, string],
        ]
      : []),
  ];
}

/** The record page: metadata, health, the markdown from git, activity and relations. */
export function RecordContent() {
  const { entity } = useEntity();
  const api = useApi(decisionRecordsApiRef);
  const findingInfo = useFindingInfo();
  const spec = entity.spec as Spec;
  const ref = {
    kind: entity.kind,
    namespace: entity.metadata.namespace ?? 'default',
    name: entity.metadata.name,
  };
  const declared = declaredFile(entity);
  const body = useAsync(
    () => (declared ? Promise.resolve(undefined) : api.recordBody(ref)),
    [api, declared, ref.kind, ref.namespace, ref.name],
  );
  const health = useAsync(
    () => api.recordHealth(ref),
    [api, ref.kind, ref.namespace, ref.name],
  );

  const decided = spec.statusCategory === 'open' ? undefined : decidedOn(spec);
  const facts: Array<[string, string]> = [
    ['Status', statusLabel(spec.status, spec.statusCategory)],
    ['Number', spec.number === undefined ? 'none' : String(spec.number)],
    ['Owner', refLabel(spec.owner ?? 'none')],
    ['Organisation', refLabel(spec.org ?? 'none')],
    ['Template', spec.template ?? 'none'],
    ['Decided on', decidedText(decided, spec.statusCategory)],
    [
      'Review by',
      spec.reviewBy ?? 'not set (the record has no review-by date)',
    ],
    ...gitFacts(spec),
    ['Completeness', `${Math.round((spec.completeness ?? 0) * 100)}%`],
  ];
  const relations = Object.entries(groupByType(entity.relations ?? [])).filter(
    ([type]) => type !== 'ownedBy' && type !== 'partOfOrg',
  );

  const subjects = Array.isArray(spec.decisionFor)
    ? (spec.decisionFor as string[])
    : [];

  const steps = [
    ...(decided ? [{ label: 'Decided', when: decided.when }] : []),
    ...(spec.activity?.lastCommitAt
      ? [{ label: 'Last change in git', when: spec.activity.lastCommitAt }]
      : []),
    ...(spec.reviewBy ? [{ label: 'Review due', when: spec.reviewBy }] : []),
    { label: 'Current status', detail: String(spec.status) },
  ];

  return (
    <div>
      <header style={{ marginBottom: 16 }}>
        <h2 style={{ marginBottom: 4 }}>
          {entity.metadata.title ?? entity.metadata.name}
        </h2>
        <p style={{ margin: 0 }}>
          <StatusPill
            label={statusLabel(spec.status, spec.statusCategory)}
            category={spec.statusCategory}
          />
          {(entity.metadata.tags ?? []).map(t => (
            <span key={t}> #{t}</span>
          ))}
        </p>
      </header>

      <Panel id="lifecycle" title="Lifecycle">
        <LifecycleTimeline steps={steps} />
      </Panel>

      <Panel id="facts" title="About this record">
        <dl
          style={{
            display: 'grid',
            gridTemplateColumns: 'max-content 1fr',
            gap: '4px 16px',
            margin: 0,
          }}
        >
          {facts.map(([k, v]) => (
            <Fragment key={k}>
              <dt style={{ fontWeight: 600 }}>{k}</dt>
              <dd style={{ margin: 0 }}>{v}</dd>
            </Fragment>
          ))}
        </dl>
        {body.value?.viewUrl && (
          <p>
            <SafeLink href={body.value.viewUrl}>View in git</SafeLink>
            {body.value.editUrl && (
              <>
                {' · '}
                <SafeLink href={body.value.editUrl}>
                  Propose a change in git
                </SafeLink>
              </>
            )}
          </p>
        )}
      </Panel>

      <Panel
        id="health"
        title="Health"
        description="Why this record scores what it does. Every deduction is explained."
      >
        {health.error && (
          <Notice kind="info">
            Health is not available: {health.error.message}
          </Notice>
        )}
        {health.value && (
          <>
            <p style={{ fontSize: '1.5rem', margin: '0 0 8px' }}>
              Score: <strong>{health.value.score}</strong> out of 100
            </p>
            <Table
              caption="Health checks"
              columns={['Check', 'Result', 'Points lost', 'Detail']}
            >
              {health.value.checks.map(c => (
                <tr key={c.id}>
                  <Td>{c.label}</Td>
                  <Td>
                    <span aria-hidden="true">{c.passed ? '✓' : '✗'}</span>{' '}
                    <span>{c.passed ? 'Passed' : 'Failed'}</span>
                  </Td>
                  <Td numeric>{c.deduction}</Td>
                  <Td>{c.detail}</Td>
                </tr>
              ))}
            </Table>
          </>
        )}
      </Panel>

      <EngagementPanel recordRef={ref} />

      <LinksPanel
        recordRef={ref}
        title={entity.metadata.title ?? entity.metadata.name}
      />

      {(spec.warnings?.length ?? 0) > 0 && (
        <Panel id="warnings" title="Findings from the last scan">
          <ul>
            {spec.warnings!.map(w => (
              <li key={`${w.code}-${w.message}`}>
                <strong>{findingInfo(w.code).label}</strong>: {w.message}{' '}
                {findingInfo(w.code).fix}
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {(spec.activity?.prs.length ?? 0) > 0 && (
        <Panel
          id="activity"
          title="Git activity"
          description={`${
            spec.activity!.commitCount
          } commits touched this record.`}
        >
          <Table
            caption="Pull requests that touched this record"
            columns={['Pull request', 'State', 'Approvals', 'Comments']}
          >
            {spec.activity!.prs.map(p => (
              <tr key={p.number}>
                <Td>
                  <SafeLink href={p.url}>
                    #{p.number} {p.title}
                  </SafeLink>
                </Td>
                <Td>{p.state}</Td>
                <Td numeric>{p.approvals}</Td>
                <Td numeric>{p.commentCount}</Td>
              </tr>
            ))}
          </Table>
        </Panel>
      )}

      <PublishPanel record={ref} entityRef={stringifyEntityRef(entity)} />

      {subjects.length > 0 && (
        <SubjectsPanel
          subjects={subjects}
          decidedOn={
            spec.statusCategory === 'accepted' ? decided?.when : undefined
          }
        />
      )}

      {relations.length > 0 && (
        <Panel
          id="relations"
          title="Related"
          description="Decisions, proposals and services this record is connected to."
        >
          <dl
            style={{
              display: 'grid',
              gridTemplateColumns: 'max-content 1fr',
              gap: '4px 16px',
              margin: 0,
            }}
          >
            {relations.map(([type, refs]) => (
              <Fragment key={type}>
                <dt style={{ fontWeight: 600 }}>{type}</dt>
                <dd style={{ margin: 0 }}>
                  {refs.map((r, i) => (
                    <Fragment key={r}>
                      {i > 0 && ', '}
                      <TextLink to={entityPath(r)}>{refLabel(r)}</TextLink>
                    </Fragment>
                  ))}
                </dd>
              </Fragment>
            ))}
          </dl>
        </Panel>
      )}

      <Panel id="body" title="Record">
        {declared && <DeclaredNotice file={declared} />}
        {body.loading && !declared && (
          <Notice kind="info">Loading the record from git…</Notice>
        )}
        {body.error && (
          <Notice kind="error">
            Could not read the record from git: {body.error.message}
          </Notice>
        )}
        {body.value && <Markdown source={body.value.markdown} />}
      </Panel>
    </div>
  );
}
