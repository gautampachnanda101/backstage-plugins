import type { Knex } from 'knex';

/** One record in one target. Fields a failed or refused attempt leaves alone keep their last published value. */
export interface PublishState {
  entityRef: string;
  target: string;
  space?: string;
  externalId?: string;
  externalUrl?: string;
  contentHash?: string;
  sourceHash?: string;
  version?: number;
  lastStatus: string;
}

const COLUMNS = {
  entityRef: 'entity_ref',
  target: 'target',
  space: 'space',
  externalId: 'external_id',
  externalUrl: 'external_url',
  contentHash: 'content_hash',
  sourceHash: 'source_hash',
  version: 'version',
  lastStatus: 'last_status',
} as const;

const fromRow = (row: Record<string, unknown>): PublishState =>
  Object.fromEntries(
    Object.entries(COLUMNS)
      .filter(([, column]) => row[column] !== null)
      .map(([key, column]) => [key, row[column]]),
  ) as unknown as PublishState;

export class PublishStateStore {
  constructor(private readonly knex: Knex) {}

  async list(entityRef: string): Promise<PublishState[]> {
    const rows = await this.knex('publish_state')
      .where({ entity_ref: entityRef })
      .orderBy('target');
    return rows.map(fromRow);
  }

  async get(
    entityRef: string,
    target: string,
  ): Promise<PublishState | undefined> {
    const row = await this.knex('publish_state')
      .where({ entity_ref: entityRef, target })
      .first();
    return row ? fromRow(row) : undefined;
  }

  async save(state: PublishState): Promise<void> {
    const row = Object.fromEntries(
      Object.entries(COLUMNS).map(([key, column]) => [
        column,
        state[key as keyof PublishState] ?? null,
      ]),
    );
    await this.knex('publish_state')
      .insert(row)
      .onConflict(['entity_ref', 'target'])
      .merge();
  }
}
