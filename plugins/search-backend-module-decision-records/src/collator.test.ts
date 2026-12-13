import { LifecycleRegistry } from '@gpachnanda/plugin-decision-records-common';
import { DecisionRecordCollatorFactory } from './collator';

const make = (i: number, hash = `h${i}`) => ({
  apiVersion: 'decisions.backstage.io/v1alpha1',
  kind: i % 2 ? 'RFC' : 'ADR',
  metadata: {
    name: `r${i}`,
    namespace: 'default',
    annotations: { 'decisions.backstage.io/content-hash': hash },
  },
  spec: {
    status: 'open',
    statusCategory: 'open',
    lifecycle: 'x',
    template: 't',
    diagrams: [{ type: 'mermaid', source: 'inline', labels: [`L${i}`] }],
  },
});

/** A catalog that serves `total` entities in pages of the requested size. */
function catalogOf(entities: any[]) {
  const queryEntities = jest.fn(async (req: any, opts: any) => {
    const from = req.cursor ? Number(req.cursor) : 0;
    const to = from + req.limit;
    return {
      items: entities.slice(from, to),
      totalItems: entities.length,
      pageInfo: to < entities.length ? { nextCursor: String(to) } : {},
      opts,
    };
  });
  return { queryEntities } as any;
}

const collect = async (f: DecisionRecordCollatorFactory) => {
  const out: any[] = [];
  for await (const d of await f.getCollator()) out.push(d);
  return out;
};

describe('DecisionRecordCollatorFactory', () => {
  const lifecycles = new LifecycleRegistry();
  const now = () => new Date('2026-12-01T00:00:00Z');
  const metadata = () =>
    jest.fn(async (refs: string[], text: string[], _token: string) =>
      refs.map(ref => ({
        ref,
        health: 90,
        ...(text.includes(ref) ? { bodyText: `text of ${ref}` } : {}),
      })),
    );

  it('T-SRCH-COL-1 turns 1,200 entities in 3 pages into 1,200 documents, 500 at a time', async () => {
    const catalog = catalogOf(Array.from({ length: 1200 }, (_, i) => make(i)));
    const f = new DecisionRecordCollatorFactory({
      kind: 'ADR',
      catalog,
      metadata: metadata(),
      lifecycles,
      now,
      token: async () => 't',
    });
    const docs = await collect(f);
    expect(docs).toHaveLength(1200);
    expect(catalog.queryEntities).toHaveBeenCalledTimes(3);
    expect(catalog.queryEntities.mock.calls[0][0]).toMatchObject({
      limit: 500,
      filter: [{ kind: 'adr' }],
    });
    expect(catalog.queryEntities.mock.calls[0][0].fields).toContain('spec');
    expect(f.type).toBe('adr');
  });

  it('T-SRCH-COL-2 fetches the text of only the records whose hash changed since the last run', async () => {
    const meta = metadata();
    const entities = [make(1), make(2)];
    const f = new DecisionRecordCollatorFactory({
      kind: 'ADR',
      catalog: catalogOf(entities),
      metadata: meta,
      lifecycles,
      now,
      token: async () => 't',
    });
    const first = await collect(f);
    expect(meta.mock.calls[0][1]).toEqual(['rfc:default/r1', 'adr:default/r2']);
    expect(first.map(d => d.text)).toEqual([
      'text of rfc:default/r1',
      'text of adr:default/r2',
    ]);
    entities[1] = make(2, 'changed');
    const second = await collect(f);
    expect(meta.mock.calls[1][1]).toEqual(['adr:default/r2']);
    expect(second.map(d => d.text)).toEqual([
      'text of rfc:default/r1',
      'text of adr:default/r2',
    ]);
  });

  it('T-SRCH-COV-3 asks the backend in batches of 100, with a fresh token each time', async () => {
    const meta = metadata();
    const token = jest.fn(async (_p: string) => 'tok');
    const f = new DecisionRecordCollatorFactory({
      kind: 'ADR',
      catalog: catalogOf(Array.from({ length: 250 }, (_, i) => make(i))),
      metadata: meta,
      lifecycles,
      now,
      token,
    });
    await collect(f);
    expect(meta.mock.calls.map(c => c[0].length)).toEqual([100, 100, 50]);
    expect(token).toHaveBeenCalledWith('catalog');
    expect(token).toHaveBeenCalledWith('decision-records');
    expect(meta.mock.calls[0][2]).toBe('tok');
  });

  it('T-SRCH-COL-3 / COV-1 every document carries authorization, diagram text and its page route', async () => {
    const f = new DecisionRecordCollatorFactory({
      kind: 'ADR',
      catalog: catalogOf([make(1)]),
      metadata: metadata(),
      lifecycles,
      now,
      token: async () => 't',
    });
    const [d] = await collect(f);
    expect(d.authorization).toEqual({ resourceRef: 'rfc:default/r1' });
    expect(d.diagramText).toBe('L1');
    expect(d.location).toBe('/catalog/default/rfc/r1');
    expect(d.health).toBe(90);
  });

  it('keeps a record without a hash out of the cache, and a record the backend does not know gets no health', async () => {
    const entity: any = make(3);
    delete entity.metadata.annotations;
    const meta = jest.fn(async (..._a: unknown[]) => []);
    const f = new DecisionRecordCollatorFactory({
      kind: 'ADR',
      catalog: catalogOf([entity]),
      metadata: meta,
      lifecycles,
      now,
      token: async () => 't',
    });
    await collect(f);
    const [d] = await collect(f);
    expect(meta.mock.calls[1][1]).toEqual(['rfc:default/r3']);
    expect(d.health).toBeUndefined();
    expect(d.text).toBe('');
  });
});

describe('DecisionRecordCollatorFactory indexed count', () => {
  it('T-SRCH-RETRY-5 counts the documents of the latest run, and starts again at 0 for the next', async () => {
    const f = new DecisionRecordCollatorFactory({
      kind: 'ADR',
      catalog: catalogOf([make(0), make(2)]),
      metadata: async refs => refs.map(ref => ({ ref, health: 1 })),
      lifecycles: new LifecycleRegistry(),
      token: async () => 't',
      now: () => new Date('2026-12-01T00:00:00Z'),
    });
    expect(f.indexed).toBe(0);
    await collect(f);
    expect(f.indexed).toBe(2);
    await f.getCollator();
    expect(f.indexed).toBe(0);
  });
});
