import type {
  DecisionKind,
  DiagramRef,
  StatusCategory,
} from '@gpachnanda/plugin-decision-records-common';
import type { RepoRef } from '../repoRef';

/** @public */
export interface PublishableRecord {
  entityRef: string;
  kind: DecisionKind;
  title: string;
  number?: number;
  status: { id: string; label: string; category: StatusCategory };
  orgPath: string[];
  /** `central` for a repository that holds records of several units; `service` for one that belongs to a service */
  location: 'central' | 'service';
  /** the name of the unit that owns the record, also when a parent page stands for it in `orgPath` */
  unit?: string;
  repo: RepoRef;
  sourceUrl: string;
  /** the record's page in Backstage, at the address readers use */
  backstageUrl: string;
  gitSha: string;
  markdown: string;
  diagrams: {
    ref: DiagramRef;
    svg?: Buffer;
    png?: Buffer;
    /** a picture kept in the repository in another format */
    image?: {
      data: Buffer;
      contentType: 'image/jpeg' | 'image/gif' | 'image/webp';
    };
  }[];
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
  /** Things the caller should record: `DRIFT_DETECTED` (the page was changed outside Backstage) and `RESTRICTION_CHECK_FAILED` (a private record's restrictions are missing or wider than the repo's readers) `PUBLISH_FAILED` (every attempt failed) and `DIAGRAM_FAILED` (the page was published, but an image could not be attached and its source is shown instead). */
  warnings?: Array<
    | 'DRIFT_DETECTED'
    | 'RESTRICTION_CHECK_FAILED'
    | 'PUBLISH_FAILED'
    | 'DIAGRAM_FAILED'
  >;
}

/** Mirrors records to an external system (ADR008). @public */
export interface DecisionRecordPublisher {
  readonly id: string;
  /** what decides where a page goes and what it is called; a change publishes every record again */
  readonly layoutKey?: string;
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
