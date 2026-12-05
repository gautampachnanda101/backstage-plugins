import { InputError } from '@backstage/errors';
import type {
  DecisionRecordEntity,
  StatusCategory,
} from '@gpachnanda/plugin-decision-records-common';
import type { Action, ActionCatalogue } from './actions';

const RELATIONS = [
  'supersedes',
  'implements',
  'relatesTo',
  'decisionFor',
] as const;
export type Relation = (typeof RELATIONS)[number];
const FLAGS = ['orphan', 'unimplemented', 'broken'] as const;
export type LinkFlag = (typeof FLAGS)[number];

type Edge = { from: string; to: string; rel: Relation };
type Counts = Record<Relation, number>;

const refOf = (r: DecisionRecordEntity) =>
  `${r.kind.toLowerCase()}:default/${r.metadata.name}`;
const zero = (): Counts => ({
  supersedes: 0,
  implements: 0,
  relatesTo: 0,
  decisionFor: 0,
});

/** The links the records state, each once: a supersede link stated by both records is one edge (MET-LNK-1). */
export function edgesOf(records: DecisionRecordEntity[]): Edge[] {
  const seen = new Map<string, Edge>();
  const add = (from: string, to: string, rel: Relation) =>
    seen.set(`${from}|${to}|${rel}`, { from, to, rel });
  for (const r of records) {
    const me = refOf(r);
    for (const t of r.spec.supersedes ?? []) add(me, t, 'supersedes');
    for (const t of r.spec.supersededBy ?? []) add(t, me, 'supersedes');
    if (r.spec.implementsRfc) add(me, r.spec.implementsRfc, 'implements');
    for (const t of r.spec.relatesTo ?? []) add(me, t, 'relatesTo');
    for (const t of r.spec.decisionFor ?? []) add(me, t, 'decisionFor');
  }
  return [...seen.values()];
}

export interface LinkRow {
  ref: string;
  kind: string;
  title: string;
  inbound: Counts;
  outbound: Counts;
  supersedeChain: number;
  brokenLinks: number;
  flags: LinkFlag[];
  actions: Action[];
}

/** Per record: links in and out, the supersede chain it sits in, and what is wrong with its links (MET-LNK-1, 2, 4). */
export function linkRows(
  records: DecisionRecordEntity[],
  actions: ActionCatalogue,
  opts: { kind?: string; flag?: string },
): LinkRow[] {
  if (opts.kind && opts.kind !== 'ADR' && opts.kind !== 'RFC') {
    throw new InputError('kind must be ADR or RFC');
  }
  if (opts.flag && !FLAGS.includes(opts.flag as LinkFlag)) {
    throw new InputError(`flag must be one of ${FLAGS.join(', ')}`);
  }
  const edges = edgesOf(records);
  const inbound = new Map<string, Counts>();
  const outbound = new Map<string, Counts>();
  const counts = (m: Map<string, Counts>, ref: string) => {
    let c = m.get(ref);
    if (!c) m.set(ref, (c = zero()));
    return c;
  };
  const chain = new Map<string, Set<string>>();
  const known = new Set(records.map(refOf));
  for (const e of edges) {
    counts(outbound, e.from)[e.rel] += 1;
    counts(inbound, e.to)[e.rel] += 1;
    if (e.rel === 'supersedes' && known.has(e.from) && known.has(e.to)) {
      const merged = new Set([
        ...(chain.get(e.from) ?? [e.from]),
        ...(chain.get(e.to) ?? [e.to]),
      ]);
      for (const m of merged) chain.set(m, merged);
    }
  }
  const implemented = new Set(
    edges.filter(e => e.rel === 'implements').map(e => e.to),
  );
  return records
    .filter(r => !opts.kind || r.kind === opts.kind)
    .map(r => {
      const ref = refOf(r);
      const out = outbound.get(ref) ?? zero();
      const inn = inbound.get(ref) ?? zero();
      const broken = (r.spec.warnings ?? []).filter(
        w => w.code === 'BROKEN_LINK' || w.code === 'BAD_LINK',
      );
      const flags: LinkFlag[] = [];
      const linked = RELATIONS.some(k => out[k] + inn[k] > 0);
      if (!linked) flags.push('orphan');
      if (
        r.kind === 'RFC' &&
        r.spec.statusCategory === ('accepted' satisfies StatusCategory) &&
        !implemented.has(ref)
      ) {
        flags.push('unimplemented');
      }
      if (broken.length) flags.push('broken');
      const link = r.metadata.annotations?.['backstage.io/view-url'];
      const what: Record<LinkFlag, string> = {
        orphan: 'the RFC or component it belongs to',
        unimplemented: '',
        broken: broken[0]?.message ?? '',
      };
      const code: Record<LinkFlag, string> = {
        orphan: 'ORPHAN',
        unimplemented: 'UNIMPLEMENTED',
        broken: 'BROKEN_LINK',
      };
      return {
        ref,
        kind: r.kind,
        title: r.metadata.title ?? r.metadata.name,
        inbound: inn,
        outbound: out,
        supersedeChain: chain.get(ref)?.size ?? 1,
        brokenLinks: broken.length,
        flags,
        actions: flags.map(f => actions.action(code[f], what[f], link)),
      };
    })
    .filter(r => !opts.flag || r.flags.includes(opts.flag as LinkFlag))
    .sort((a, b) => a.ref.localeCompare(b.ref));
}

export interface Neighbour {
  ref: string;
  kind: string;
  title: string;
  statusCategory?: StatusCategory;
  relation: Relation;
  direction: 'out' | 'in';
  depth: 1 | 2;
}

/** What a record links to, and what links to it, up to two links away; things that are not records end the path (MET-LNK-3). */
export function neighbours(
  records: DecisionRecordEntity[],
  ref: string,
): Neighbour[] | undefined {
  const byRef = new Map(records.map(r => [refOf(r), r]));
  if (!byRef.has(ref)) return undefined;
  const adjacent = new Map<
    string,
    Array<{ other: string; rel: Relation; dir: 'out' | 'in' }>
  >();
  const link = (a: string, other: string, rel: Relation, dir: 'out' | 'in') =>
    adjacent.set(a, [...(adjacent.get(a) ?? []), { other, rel, dir }]);
  for (const e of edgesOf(records)) {
    link(e.from, e.to, e.rel, 'out');
    link(e.to, e.from, e.rel, 'in');
  }
  const seen = new Set([ref]);
  const out: Neighbour[] = [];
  let frontier = [ref];
  for (const depth of [1, 2] as const) {
    const next: string[] = [];
    for (const here of frontier) {
      for (const { other, rel, dir } of adjacent.get(here) ?? []) {
        if (seen.has(other)) continue;
        seen.add(other);
        const r = byRef.get(other);
        out.push({
          ref: other,
          kind: r ? r.kind : other.slice(0, other.indexOf(':')),
          title: r
            ? r.metadata.title ?? r.metadata.name
            : other.slice(other.lastIndexOf('/') + 1),
          ...(r ? { statusCategory: r.spec.statusCategory } : {}),
          relation: rel,
          direction: dir,
          depth,
        });
        if (r) next.push(other);
      }
    }
    frontier = next;
  }
  return out;
}
