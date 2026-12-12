import type { Entity } from '@backstage/catalog-model';
import type { IndexableDocument } from '@backstage/plugin-search-common';
import {
  ANNOTATION_CONFLUENCE_PAGE,
  ANNOTATION_REPO,
  type DecisionRecordEntity,
  type DecisionRecordSpec,
  type LifecycleRegistry,
  type StatusCategory,
} from '@gpachnanda/plugin-decision-records-common';

const MAX_TEXT = 100_000;

/** The search document of one ADR or RFC (SPEC-07 §1). @public */
export type DecisionRecordDocument = IndexableDocument & {
  kind: 'ADR' | 'RFC';
  entityRef: string;
  number?: number;
  status: string;
  statusLabel: string;
  statusCategory: StatusCategory;
  lifecycle: string;
  org?: string;
  orgPath: string[];
  owner?: string;
  tags: string[];
  template: string;
  linkedKinds: string[];
  placement: DecisionRecordSpec['location'];
  scm?: 'github' | 'gitlab' | 'bitbucketCloud' | 'azure';
  repo: string;
  updatedAt?: string;
  health?: number;
  /** low under 50, medium under 80, high from 80 (SRCH-DOC-4) */
  healthBand?: 'low' | 'medium' | 'high';
  /** none with no comments, some up to 5, busy above */
  discussionBand: 'none' | 'some' | 'busy';
  /** last-30-days, last-90-days or older */
  updatedBand?: 'last-30-days' | 'last-90-days' | 'older';
  openPr: boolean;
  noReview: boolean;
  commentCount: number;
  reviewOverdue: boolean;
  hasDiagrams: boolean;
  diagramTypes: string[];
  diagramText: string;
  published: 'yes' | 'no';
  authorization: { resourceRef: string };
};

/** What the collator adds to the entity. @public */
export interface DocumentInputs {
  lifecycles: LifecycleRegistry;
  now: Date;
  health?: number;
  bodyText?: string;
}

const DAY_MS = 86_400_000;

function healthBand(health?: number): DecisionRecordDocument['healthBand'] {
  if (health === undefined) return undefined;
  if (health < 50) return 'low';
  return health < 80 ? 'medium' : 'high';
}

function discussionBand(
  comments: number,
): DecisionRecordDocument['discussionBand'] {
  if (comments === 0) return 'none';
  return comments <= 5 ? 'some' : 'busy';
}

function updatedBand(
  updatedAt: string | undefined,
  now: Date,
): DecisionRecordDocument['updatedBand'] {
  if (!updatedAt) return undefined;
  const days = (now.getTime() - Date.parse(updatedAt)) / DAY_MS;
  if (days <= 30) return 'last-30-days';
  return days <= 90 ? 'last-90-days' : 'older';
}

function scmOf(repo: string): DecisionRecordDocument['scm'] {
  const host = repo.split('/')[0];
  if (host.includes('github')) return 'github';
  if (host.includes('gitlab')) return 'gitlab';
  if (host === 'bitbucket.org') return 'bitbucketCloud';
  if (host === 'dev.azure.com') return 'azure';
  return undefined;
}

/** Turns a record entity into its search document. Holds no comment text and no login (SPEC-07 Must not). @public */
export function toDocument(
  entity: Entity,
  { lifecycles, now, health, bodyText }: DocumentInputs,
): DecisionRecordDocument {
  const e = entity as DecisionRecordEntity;
  const s = e.spec;
  const kind = e.kind.toLowerCase();
  const name = e.metadata.name;
  const ref = `${kind}:${e.metadata.namespace ?? 'default'}/${name}`;
  const a = e.metadata.annotations ?? {};
  const repo = a[ANNOTATION_REPO] ?? '';
  const prs = s.activity?.prs ?? [];
  const status = lifecycles
    .get(s.lifecycle)
    ?.statuses.find(x => x.id === s.status);
  const diagrams = s.diagrams ?? [];
  const comments = prs.reduce((n, p) => n + p.commentCount, 0);
  return {
    title: e.metadata.title ?? name,
    text: (bodyText ?? '').slice(0, MAX_TEXT),
    location: `/catalog/${e.metadata.namespace ?? 'default'}/${kind}/${name}`,
    authorization: { resourceRef: ref },
    kind: e.kind,
    entityRef: ref,
    number: s.number,
    status: s.status,
    statusLabel: status?.label ?? s.status,
    statusCategory: s.statusCategory,
    lifecycle: s.lifecycle,
    org: s.org,
    orgPath: s.org ? [s.org] : [],
    owner: s.owner,
    tags: e.metadata.tags ?? [],
    template: s.template,
    linkedKinds: [...new Set((s.decisionFor ?? []).map(r => r.split(':')[0]))],
    placement: s.location,
    scm: scmOf(repo),
    repo,
    updatedAt: s.activity?.lastCommitAt,
    health,
    healthBand: healthBand(health),
    discussionBand: discussionBand(comments),
    updatedBand: updatedBand(s.activity?.lastCommitAt, now),
    openPr: prs.some(p => p.state === 'open'),
    noReview: prs.some(p => p.state === 'merged' && p.approvals === 0),
    commentCount: comments,
    reviewOverdue:
      s.statusCategory === 'accepted' &&
      !!s.reviewBy &&
      Date.parse(s.reviewBy) < now.getTime(),
    hasDiagrams: diagrams.length > 0,
    diagramTypes: [...new Set(diagrams.map(d => d.type))],
    diagramText: diagrams.flatMap(d => d.labels ?? []).join(' '),
    published: a[ANNOTATION_CONFLUENCE_PAGE] ? 'yes' : 'no',
  };
}
