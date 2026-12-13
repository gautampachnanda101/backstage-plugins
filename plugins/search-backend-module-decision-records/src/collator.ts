import type { CatalogApi } from '@backstage/catalog-client';
import type { Entity } from '@backstage/catalog-model';
import type { DocumentCollatorFactory } from '@backstage/plugin-search-common';
import {
  ANNOTATION_CONTENT_HASH,
  type LifecycleRegistry,
} from '@gpachnanda/plugin-decision-records-common';
import { Readable } from 'node:stream';
import { toDocument, type DecisionRecordDocument } from './document';

const PAGE = 500;
const BATCH = 100;
const FIELDS = [
  'kind',
  'metadata.name',
  'metadata.namespace',
  'metadata.title',
  'metadata.tags',
  'metadata.annotations',
  'spec',
];

/** What the backend answers for one record (SRCH-COL-3). @public */
export interface RecordMetadata {
  ref: string;
  health: number;
  bodyText?: string;
}

/** Options for {@link DecisionRecordCollatorFactory}. @public */
export interface CollatorOptions {
  /** each kind is its own document type (SRCH-COL-1) */
  kind: 'ADR' | 'RFC';
  catalog: Pick<CatalogApi, 'queryEntities'>;
  /** asks the decision-records backend; `text` lists the refs that need their body text */
  metadata: (
    refs: string[],
    text: string[],
    token: string,
  ) => Promise<RecordMetadata[]>;
  /** a service token for the named plugin (SRCH-COL-3) */
  token: (targetPluginId: 'catalog' | 'decision-records') => Promise<string>;
  lifecycles: LifecycleRegistry;
  now: () => Date;
}

/** Collects ADRs and RFCs for the search index. Bodies are fetched again only when the content hash changes (SRCH-COL-4). @public */
export class DecisionRecordCollatorFactory implements DocumentCollatorFactory {
  readonly type: string;
  /** body text by content hash, kept between runs */
  private readonly bodies = new Map<string, string>();

  constructor(private readonly o: CollatorOptions) {
    this.type = o.kind.toLowerCase();
  }

  /** How many documents the latest run produced, so a run that found no records can be repeated (SRCH-COL-6). */
  indexed = 0;

  async getCollator(): Promise<Readable> {
    this.indexed = 0;
    return Readable.from(this.documents());
  }

  private async *documents(): AsyncGenerator<DecisionRecordDocument> {
    let cursor: string | undefined;
    do {
      const token = await this.o.token('catalog');
      const page = await this.o.catalog.queryEntities(
        cursor
          ? { cursor, limit: PAGE, fields: FIELDS }
          : {
              limit: PAGE,
              fields: FIELDS,
              filter: [{ kind: this.type }],
            },
        { token },
      );
      yield* this.convert(page.items);
      cursor = page.pageInfo.nextCursor;
    } while (cursor);
  }

  private async *convert(
    items: Entity[],
  ): AsyncGenerator<DecisionRecordDocument> {
    const refOf = (e: Entity) =>
      `${e.kind.toLowerCase()}:${e.metadata.namespace}/${e.metadata.name}`;
    const hashOf = (e: Entity) =>
      e.metadata.annotations?.[ANNOTATION_CONTENT_HASH];
    for (let i = 0; i < items.length; i += BATCH) {
      const batch = items.slice(i, i + BATCH);
      const stale = batch.filter(e => {
        const h = hashOf(e);
        return !h || !this.bodies.has(h);
      });
      const token = await this.o.token('decision-records');
      const answers = new Map(
        (await this.o.metadata(batch.map(refOf), stale.map(refOf), token)).map(
          m => [m.ref, m],
        ),
      );
      for (const e of batch) {
        const answer = answers.get(refOf(e));
        const h = hashOf(e);
        if (h && answer?.bodyText !== undefined)
          this.bodies.set(h, answer.bodyText);
        this.indexed++;
        yield toDocument(e, {
          lifecycles: this.o.lifecycles,
          now: this.o.now(),
          health: answer?.health,
          bodyText: h ? this.bodies.get(h) : answer?.bodyText,
        });
      }
    }
  }
}
