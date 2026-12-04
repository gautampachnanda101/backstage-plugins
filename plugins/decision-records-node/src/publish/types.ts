import type {
  DecisionKind,
  DiagramRef,
  StatusCategory,
} from '@backstage-community/plugin-decision-records-common';
import type { RepoRef } from '../repoRef';

/** @public */
export interface PublishableRecord {
  entityRef: string;
  kind: DecisionKind;
  title: string;
  number?: number;
  status: { id: string; label: string; category: StatusCategory };
  orgPath: string[];
  repo: RepoRef;
  sourceUrl: string;
  gitSha: string;
  markdown: string;
  diagrams: { ref: DiagramRef; svg?: Buffer; png?: Buffer }[];
  tags: string[];
  owner?: string;
  deciders: string[];
  date?: string;
  visibility: 'public' | 'internal' | 'private';
  contentHash: string;
}

/** @public */
export interface PublishSettings {
  enabled: boolean;
  mode: 'auto' | 'manual';
  target: Record<string, unknown>;
}

/** @public */
export interface PublishResult {
  status: 'published' | 'skipped-unchanged' | 'refused' | 'failed';
  externalId?: string;
  externalUrl?: string;
  version?: number;
  reason?: string;
}

/** Mirrors records to an external system (ADR008). @public */
export interface DecisionRecordPublisher {
  readonly id: string;
  publish(
    record: PublishableRecord,
    settings: PublishSettings,
    previous?: { externalId: string; contentHash: string; version: number },
  ): Promise<PublishResult>;
  retire?(
    externalId: string,
    reason: 'superseded' | 'deleted',
  ): Promise<PublishResult>;
  testConnection?(): Promise<{ ok: boolean; message: string }>;
}
