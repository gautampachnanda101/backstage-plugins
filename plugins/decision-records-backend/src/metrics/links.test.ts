import type {
  DecisionRecordEntity,
  DecisionRecordSpec,
} from '@gpachnanda/plugin-decision-records-common';
import { ActionCatalogue } from './actions';
import { linkRows, neighbours } from './links';

function rec(
  name: string,
  kind: 'ADR' | 'RFC',
  spec: Partial<DecisionRecordSpec> = {},
): DecisionRecordEntity {
  return {
    apiVersion: 'decisions.backstage.io/v1alpha1',
    kind,
    metadata: { name, title: `Title ${name}` },
    spec: {
      status: 'accepted',
      statusCategory: 'accepted',
      lifecycle: 'l',
      template: 'madr',
      completeness: 1,
      diagrams: [],
      scope: 's',
      location: 'central',
      ...spec,
    },
  };
}
const adr = (n: string, s: Partial<DecisionRecordSpec> = {}) =>
  rec(n, 'ADR', s);
const rfc = (n: string, s: Partial<DecisionRecordSpec> = {}) =>
  rec(n, 'RFC', s);

const records = [
  // a supersede chain of three
  adr('s1', { supersededBy: ['adr:default/s2'] }),
  adr('s2', {
    supersedes: ['adr:default/s1'],
    supersededBy: ['adr:default/s3'],
  }),
  adr('s3', { supersedes: ['adr:default/s2'] }),
  // an RFC carried out by two ADRs
  rfc('rfc1'),
  adr('implA', { implementsRfc: 'rfc:default/rfc1' }),
  adr('implB', { implementsRfc: 'rfc:default/rfc1' }),
  // a record that decides for two components, and one that relates to another
  adr('deci', {
    decisionFor: ['component:default/c1', 'component:default/c2'],
    relatesTo: ['adr:default/s3'],
  }),
  // flags
  adr('lonely'),
  rfc('open-rfc'),
  adr('broken', {
    decisionFor: ['component:default/c1'],
    warnings: [{ code: 'BROKEN_LINK', message: 'x' }],
  }),
];
const rows = (opts = {}) => linkRows(records, new ActionCatalogue(), opts);
const row = (name: string) => rows().find(r => r.ref.endsWith(`/${name}`))!;

describe('linkRows', () => {
  it('T-MET-LNK-1 counts links in and out per relation, and the length of a supersede chain', () => {
    expect(row('s2')).toMatchObject({
      outbound: { supersedes: 1, implements: 0, relatesTo: 0, decisionFor: 0 },
      inbound: { supersedes: 1, implements: 0, relatesTo: 0, decisionFor: 0 },
      supersedeChain: 3,
    });
    expect(row('s1').supersedeChain).toBe(3);
    expect(row('s3').supersedeChain).toBe(3);
    expect(row('lonely').supersedeChain).toBe(1);
  });

  it('T-MET-LNK-1 counts an RFC carried out by two ADRs, and a record that decides for two components', () => {
    expect(row('rfc1').inbound.implements).toBe(2);
    expect(row('implA').outbound.implements).toBe(1);
    expect(row('deci').outbound).toMatchObject({
      decisionFor: 2,
      relatesTo: 1,
    });
    expect(row('s3').inbound.relatesTo).toBe(1);
  });

  it('T-MET-LNK-1 counts a supersede link once even when both records state it', () => {
    expect(row('s1').inbound.supersedes).toBe(1);
    expect(row('s2').inbound.supersedes).toBe(1);
    expect(row('s2').outbound.supersedes).toBe(1);
  });

  it('T-MET-LNK-2 flags orphans, accepted RFCs nobody carries out, and records with broken links', () => {
    expect(row('lonely').flags).toEqual(['orphan']);
    expect(row('open-rfc').flags).toEqual(['orphan', 'unimplemented']);
    expect(row('broken')).toMatchObject({ flags: ['broken'], brokenLinks: 1 });
    expect(row('rfc1').flags).toEqual([]);
    expect(row('deci').flags).toEqual([]);
    expect(row('implA').flags).toEqual([]);
  });

  it('T-MET-LNK-2 does not call an RFC unimplemented before it is accepted', () => {
    const draft = rfc('draft', {
      statusCategory: 'open',
      decisionFor: ['component:default/c'],
    });
    const [r] = linkRows([draft], new ActionCatalogue(), {});
    expect(r.flags).toEqual([]);
  });

  it('T-MET-LNK-2 filters by kind and flag, and rejects ones it does not know', () => {
    expect(rows({ flag: 'orphan' }).map(r => r.ref)).toEqual([
      'adr:default/lonely',
      'rfc:default/open-rfc',
    ]);
    expect(
      rows({ kind: 'RFC' })
        .map(r => r.ref)
        .sort(),
    ).toEqual(['rfc:default/open-rfc', 'rfc:default/rfc1']);
    expect(() => rows({ flag: 'weird' })).toThrow(/flag must be/);
    expect(() => rows({ kind: 'SPEC' })).toThrow(/kind must be/);
  });

  it('T-MET-LNK-4 gives every flagged record an action, and an unflagged one none', () => {
    expect(row('lonely').actions).toEqual([
      expect.objectContaining({
        code: 'ORPHAN',
        label: 'Link this record',
        detail: 'Link this record to the RFC or component it belongs to.',
      }),
    ]);
    expect(row('open-rfc').actions.map(a => a.code)).toEqual([
      'ORPHAN',
      'UNIMPLEMENTED',
    ]);
    expect(row('broken').actions.map(a => a.code)).toEqual(['BROKEN_LINK']);
    expect(row('rfc1').actions).toEqual([]);
  });

  it('T-MET-LNK-1 ignores links to records that do not exist and tolerates a missing title', () => {
    const lonelyLink = adr('x', { supersedes: ['adr:default/ghost'] });
    delete lonelyLink.metadata.title;
    const [r] = linkRows([lonelyLink], new ActionCatalogue(), {});
    expect(r.title).toBe('x');
    expect(r.outbound.supersedes).toBe(1);
    expect(r.supersedeChain).toBe(1);
  });
});

describe('neighbours', () => {
  it('T-MET-LNK-3 returns the records and things within two links, each with its relation and distance', () => {
    const out = neighbours(records, 'adr:default/implA')!;
    expect(out.map(n => [n.ref, n.relation, n.direction, n.depth])).toEqual([
      ['rfc:default/rfc1', 'implements', 'out', 1],
      ['adr:default/implB', 'implements', 'in', 2],
    ]);
    expect(out[0]).toMatchObject({
      kind: 'RFC',
      title: 'Title rfc1',
      statusCategory: 'accepted',
    });
  });

  it('T-MET-LNK-3 includes things the record decides for at distance one, without going further', () => {
    const out = neighbours(records, 'adr:default/deci')!;
    expect(out.find(n => n.ref === 'component:default/c1')).toEqual({
      ref: 'component:default/c1',
      kind: 'component',
      title: 'c1',
      relation: 'decisionFor',
      direction: 'out',
      depth: 1,
    });
    expect(out.map(n => n.ref)).toEqual(
      expect.arrayContaining(['adr:default/s3', 'adr:default/s2']),
    );
    // c1 is also decided for by "broken", but only records are followed onwards
    expect(out.map(n => n.ref)).not.toContain('adr:default/broken');
  });

  it('T-MET-LNK-3 is empty for a record with no links, and undefined for a record that does not exist', () => {
    expect(neighbours(records, 'adr:default/lonely')).toEqual([]);
    expect(neighbours(records, 'adr:default/ghost')).toBeUndefined();
  });

  it('T-MET-LNK-3 names a neighbour by its name when it has no title', () => {
    const bare = adr('bare', { relatesTo: ['adr:default/other'] });
    delete bare.metadata.title;
    const other = adr('other');
    expect(neighbours([bare, other], 'adr:default/other')![0].title).toBe(
      'bare',
    );
  });
});

describe('linkRows broken links', () => {
  it('T-MET-LNK-2 counts both kinds of link warning', () => {
    const r = adr('two', {
      decisionFor: ['component:default/c'],
      warnings: [
        { code: 'BAD_LINK', message: 'bad' },
        { code: 'BROKEN_LINK', message: 'broken' },
        { code: 'NO_STATUS', message: 'other' },
      ],
    });
    const [only] = linkRows([r], new ActionCatalogue(), {});
    expect(only.brokenLinks).toBe(2);
    expect(only.actions[0].detail).toBe('bad');
  });
});
