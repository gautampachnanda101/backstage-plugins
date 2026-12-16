import { publishContentHash } from './hash';
import type { PublishableRecord } from './types';

type Input = Omit<PublishableRecord, 'contentHash'>;

const record = (over: Partial<Input> = {}): Input => ({
  entityRef: 'adr:default/x',
  kind: 'ADR',
  title: 'Use Kafka',
  status: { id: 'accepted', label: 'Accepted', category: 'accepted' },
  orgPath: ['acme'],
  location: 'service',
  repo: {
    type: 'github',
    host: 'github.com',
    owner: 'acme',
    name: 'pay',
  } as never,
  sourceUrl: 'https://x',
  backstageUrl: 'https://backstage.acme.io/catalog/default/adr/x',
  gitSha: 'abc',
  markdown: '# Use Kafka',
  diagrams: [
    { ref: { type: 'mermaid', source: 'inline' }, svg: Buffer.from('one') },
    { ref: { type: 'plantuml', source: 'inline' }, png: Buffer.from('two') },
  ],
  tags: ['a'],
  owner: 'team-a',
  deciders: ['ana'],
  visibility: 'internal',
  ...over,
});

describe('publishContentHash', () => {
  it('T-NODE-PUB-1 is a sha-256 hex string', () => {
    expect(publishContentHash(record())).toMatch(/^[0-9a-f]{64}$/);
  });

  it('T-NODE-PUB-1 is stable under diagram reordering', () => {
    const r = record();
    expect(
      publishContentHash({ ...r, diagrams: [...r.diagrams].reverse() }),
    ).toBe(publishContentHash(r));
  });

  it('T-NODE-PUB-1 changes when the markdown, title, status, tags, owner, deciders or a diagram changes', () => {
    const base = publishContentHash(record());
    const changed = [
      record({ markdown: '# Other' }),
      record({ backstageUrl: 'https://elsewhere/catalog/default/adr/x' }),
      record({ title: 'Use Pulsar' }),
      record({
        status: { id: 'rejected', label: 'Rejected', category: 'rejected' },
      }),
      record({ tags: ['b'] }),
      record({ owner: 'team-b' }),
      record({ deciders: ['bo'] }),
      record({
        diagrams: [
          { ref: { type: 'd2', source: 'inline' }, svg: Buffer.from('x') },
        ],
      }),
    ].map(r => publishContentHash(r));
    for (const h of changed) expect(h).not.toBe(base);
    expect(new Set(changed).size).toBe(changed.length);
  });

  it('T-NODE-PUB-1 ignores what is not content: the status label, git sha, urls and visibility', () => {
    const base = publishContentHash(record());
    expect(
      publishContentHash(
        record({
          status: { id: 'accepted', label: 'Agreed', category: 'accepted' },
          gitSha: 'def',
          sourceUrl: 'https://y',
          visibility: 'private',
        }),
      ),
    ).toBe(base);
  });

  it('T-NODE-PUB-1 changes when the record moves or the publisher lays pages out differently', () => {
    const base = publishContentHash(record());
    for (const over of [
      { location: 'central' as const },
      { unit: 'Payments' },
      { orgPath: ['acme', 'fintech'] },
    ]) {
      expect(publishContentHash(record(over))).not.toBe(base);
    }
    expect(publishContentHash(record(), 'other')).not.toBe(base);
  });

  it('T-NODE-PUB-1 a diagram with no image hashes as empty, and a png wins over an svg', () => {
    const a = record({
      diagrams: [{ ref: { type: 'mermaid', source: 'inline' } }],
    });
    const b = record({
      diagrams: [
        {
          ref: { type: 'mermaid', source: 'inline' },
          png: Buffer.from('p'),
          svg: Buffer.from('s'),
        },
      ],
    });
    const c = record({
      diagrams: [
        { ref: { type: 'mermaid', source: 'inline' }, png: Buffer.from('p') },
      ],
    });
    expect(publishContentHash(a)).not.toBe(publishContentHash(b));
    expect(publishContentHash(b)).toBe(publishContentHash(c));
  });
});
