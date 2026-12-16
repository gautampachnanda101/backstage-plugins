import { InputError, NotAllowedError, NotFoundError } from '@backstage/errors';
import type { Knex } from 'knex';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';

const MAX_PER_READER = 100;
const MAX_QUERY_BYTES = 10_000;

const querySchema = z
  .object({
    term: z.string().max(1000).optional(),
    types: z.array(z.string().max(100)).max(20).optional(),
    filters: z.record(z.unknown()).optional(),
  })
  .strict();

/** What the search page holds: the term, the result types and the filters. */
export type SavedQuery = z.infer<typeof querySchema>;

export interface SavedSearch {
  id: string;
  ownerRef: string;
  name: string;
  query: SavedQuery;
  shared: boolean;
}

interface Row {
  id: string;
  owner_ref: string;
  name: string;
  query: string;
  shared: boolean | number;
}

/** A reader's saved searches, kept in Backstage's database (SRCH-FE-4). A shared one is visible to every signed-in reader. */
export class SavedSearchService {
  constructor(private readonly knex: Knex) {}

  /** The reader's own searches and the shared ones, newest first, at most `limit` (1 to 100). */
  async list(ownerRef: string, limit = MAX_PER_READER): Promise<SavedSearch[]> {
    const rows: Row[] = await this.knex('saved_searches')
      .where({ owner_ref: ownerRef })
      .orWhere({ shared: true })
      .orderBy([{ column: 'created_at', order: 'desc' }, { column: 'id' }])
      .limit(limit);
    return rows.map(r => ({
      id: r.id,
      ownerRef: r.owner_ref,
      name: r.name,
      query: JSON.parse(r.query),
      shared: Boolean(r.shared),
    }));
  }

  async save(
    ownerRef: string,
    input: { name: string; query: SavedQuery; shared: boolean },
  ): Promise<SavedSearch> {
    const name = input.name.trim();
    if (!name || name.length > 100)
      throw new InputError('The name must be 1 to 100 characters');
    const query = querySchema.safeParse(input.query);
    if (!query.success)
      throw new InputError(
        `The query is not valid: ${query.error.issues[0].message}`,
      );
    const text = JSON.stringify(query.data);
    if (text.length > MAX_QUERY_BYTES)
      throw new InputError('The query is too large');
    const [{ n }] = await this.knex('saved_searches')
      .where({ owner_ref: ownerRef })
      .count({ n: '*' });
    if (Number(n) >= MAX_PER_READER)
      throw new InputError(
        `You can keep at most ${MAX_PER_READER} saved searches`,
      );
    const saved = {
      id: randomUUID(),
      ownerRef,
      name,
      query: query.data,
      shared: input.shared,
    };
    await this.knex('saved_searches').insert({
      id: saved.id,
      owner_ref: ownerRef,
      name,
      query: text,
      shared: input.shared,
    });
    return saved;
  }

  async remove(ownerRef: string, id: string): Promise<void> {
    const row: Row | undefined = await this.knex('saved_searches')
      .where({ id })
      .first();
    if (!row) throw new NotFoundError(`Saved search ${id} not found`);
    if (row.owner_ref !== ownerRef)
      throw new NotAllowedError('This saved search is not yours');
    await this.knex('saved_searches').where({ id }).delete();
  }
}
