import type { Entity } from '@backstage/catalog-model';
import type { JSONSchema7 } from 'json-schema';
import type { StatusCategory } from '../lifecycle/types';
import {
  ADR_KIND,
  DECISION_API_VERSION,
  DecisionKind,
  RFC_KIND,
} from './constants';

/** @public */
export const DIAGRAM_TYPES = [
  'mermaid',
  'plantuml',
  'c4plantuml',
  'graphviz',
  'd2',
  'structurizr',
  'bpmn',
  'excalidraw',
  'ditaa',
  'nomnoml',
  'vega',
  'vegalite',
  'wavedrom',
  'drawio',
  'likec4',
  'image',
] as const;
/** @public */
export type DiagramType = (typeof DIAGRAM_TYPES)[number];

/** @public */
export type DiagramRef = {
  type: DiagramType;
  source: 'inline' | 'path';
  path?: string;
  alt?: string;
  labels?: string[];
  view?: string;
};

/** A parse or link warning carried on the entity (ADR020). @public */
export type RecordWarning = { code: string; message: string };

/** Summary of one pull request that touched a record (counts and timings only; ADR009). @public */
export type PullRequestSummary = {
  number: number;
  url: string;
  state: 'open' | 'merged' | 'closed';
  title: string;
  openedAt: string;
  mergedAt?: string;
  closedAt?: string;
  firstReviewAt?: string;
  approvals: number;
  commentCount: number;
  reviewThreads: number;
  resolvedThreads: number;
  participants: number;
  /** who reviewed; hashed, with the clear `login` only when `showLogins` is on (CAT-ACT-1, ADR026) */
  reviewers?: PullRequestReviewer[];
  /** who commented, with counts per person (CAT-ACT-1, ADR026) */
  commenters?: PullRequestCommenter[];
};

/** A reviewer of a pull request, by hash. @public */
export type PullRequestReviewer = {
  hash: string;
  login?: string;
  ref?: string;
  approved: boolean;
};

/** A commenter on a pull request, by hash, with counts only. @public */
export type PullRequestCommenter = {
  hash: string;
  login?: string;
  ref?: string;
  reviewComments: number;
  conversationComments: number;
};

/** Bounded git activity summary carried on the entity (ADR020). @public */
export type RecordActivity = {
  collectedAt: string;
  commitCount: number;
  firstCommitAt?: string;
  lastCommitAt?: string;
  prs: PullRequestSummary[];
  branches: { name: string; lastCommitAt: string }[];
};

/** @public */
export type DecisionRecordSpec = {
  number?: number;
  status: string;
  statusCategory: StatusCategory;
  lifecycle: string;
  owner?: string;
  org?: string;
  date?: string;
  reviewBy?: string;
  deciders?: string[];
  consulted?: string[];
  informed?: string[];
  crypto?: string[];
  supersedes?: string[];
  supersededBy?: string[];
  relatesTo?: string[];
  decisionFor?: string[];
  implementsRfc?: string;
  /** the record's category, such as `security` (see `decisionRecords.rules.types`) */
  type?: string;
  template: string;
  completeness: number;
  diagrams: DiagramRef[];
  scope: string;
  location: 'central' | 'service';
  mirrors?: string[];
  lifecycleState?: 'draft';
  warnings?: RecordWarning[];
  activity?: RecordActivity;
};

/** @public */
export interface DecisionRecordEntity extends Entity {
  apiVersion: typeof DECISION_API_VERSION;
  kind: DecisionKind;
  spec: DecisionRecordSpec;
}

/** @public */
export function isDecisionRecordEntity(e: Entity): e is DecisionRecordEntity {
  return (
    e.apiVersion === DECISION_API_VERSION &&
    (e.kind === ADR_KIND || e.kind === RFC_KIND)
  );
}

const strArray: JSONSchema7 = { type: 'array', items: { type: 'string' } };

function schemaFor(kind: DecisionKind): JSONSchema7 {
  return {
    $id: `${DECISION_API_VERSION}/${kind}`,
    type: 'object',
    required: ['apiVersion', 'kind', 'spec'],
    properties: {
      apiVersion: { enum: [DECISION_API_VERSION] },
      kind: { enum: [kind] },
      spec: {
        type: 'object',
        required: [
          'status',
          'statusCategory',
          'lifecycle',
          'template',
          'completeness',
          'diagrams',
          'scope',
          'location',
        ],
        properties: {
          number: { type: 'integer', minimum: 0 },
          status: { type: 'string', minLength: 1 },
          statusCategory: {
            enum: ['open', 'accepted', 'rejected', 'retired', 'superseded'],
          },
          lifecycle: { type: 'string', minLength: 1 },
          owner: { type: 'string' },
          org: { type: 'string' },
          date: { type: 'string' },
          reviewBy: { type: 'string' },
          deciders: strArray,
          consulted: strArray,
          informed: strArray,
          crypto: strArray,
          supersedes: strArray,
          supersededBy: strArray,
          relatesTo: strArray,
          decisionFor: strArray,
          implementsRfc: { type: 'string' },
          type: { type: 'string' },
          template: { type: 'string', minLength: 1 },
          completeness: { type: 'number', minimum: 0, maximum: 1 },
          diagrams: {
            type: 'array',
            items: {
              type: 'object',
              required: ['type', 'source'],
              properties: {
                type: { enum: [...DIAGRAM_TYPES] },
                source: { enum: ['inline', 'path'] },
                path: { type: 'string' },
                alt: { type: 'string' },
                labels: strArray,
                view: { type: 'string' },
              },
            },
          },
          scope: { type: 'string', minLength: 1 },
          location: { enum: ['central', 'service'] },
          mirrors: strArray,
          lifecycleState: { enum: ['draft'] },
          warnings: {
            type: 'array',
            items: {
              type: 'object',
              required: ['code', 'message'],
              properties: {
                code: { type: 'string' },
                message: { type: 'string' },
              },
            },
          },
          activity: {
            type: 'object',
            required: ['collectedAt', 'commitCount', 'prs', 'branches'],
            properties: {
              collectedAt: { type: 'string' },
              commitCount: { type: 'integer', minimum: 0 },
              firstCommitAt: { type: 'string' },
              lastCommitAt: { type: 'string' },
              prs: {
                type: 'array',
                maxItems: 20,
                items: {
                  type: 'object',
                  required: [
                    'number',
                    'url',
                    'state',
                    'title',
                    'openedAt',
                    'approvals',
                    'commentCount',
                    'reviewThreads',
                    'resolvedThreads',
                    'participants',
                  ],
                  properties: {
                    number: { type: 'integer' },
                    url: { type: 'string' },
                    state: { enum: ['open', 'merged', 'closed'] },
                    title: { type: 'string' },
                    openedAt: { type: 'string' },
                    mergedAt: { type: 'string' },
                    closedAt: { type: 'string' },
                    firstReviewAt: { type: 'string' },
                    approvals: { type: 'integer', minimum: 0 },
                    commentCount: { type: 'integer', minimum: 0 },
                    reviewThreads: { type: 'integer', minimum: 0 },
                    resolvedThreads: { type: 'integer', minimum: 0 },
                    participants: { type: 'integer', minimum: 0 },
                    reviewers: {
                      type: 'array',
                      maxItems: 20,
                      items: {
                        type: 'object',
                        required: ['hash', 'approved'],
                        properties: {
                          hash: { type: 'string' },
                          login: { type: 'string' },
                          ref: { type: 'string' },
                          approved: { type: 'boolean' },
                        },
                      },
                    },
                    commenters: {
                      type: 'array',
                      maxItems: 20,
                      items: {
                        type: 'object',
                        required: [
                          'hash',
                          'reviewComments',
                          'conversationComments',
                        ],
                        properties: {
                          hash: { type: 'string' },
                          login: { type: 'string' },
                          ref: { type: 'string' },
                          reviewComments: { type: 'integer', minimum: 0 },
                          conversationComments: {
                            type: 'integer',
                            minimum: 0,
                          },
                        },
                      },
                    },
                  },
                },
              },
              branches: {
                type: 'array',
                items: {
                  type: 'object',
                  required: ['name', 'lastCommitAt'],
                  properties: {
                    name: { type: 'string' },
                    lastCommitAt: { type: 'string' },
                  },
                },
              },
            },
          },
        },
      },
    },
  };
}

/** @public */
export const adrEntitySchema: JSONSchema7 = schemaFor(ADR_KIND);
/** @public */
export const rfcEntitySchema: JSONSchema7 = schemaFor(RFC_KIND);
