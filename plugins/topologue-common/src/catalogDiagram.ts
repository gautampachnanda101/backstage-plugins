/*
 * Copyright 2026 The Backstage Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/** One catalog entity, as far as a diagram needs it (SPEC-13 §9). @public */
export interface GraphEntity {
  /** the entity reference, `kind:namespace/name` in lower case */
  ref: string;
  kind: string;
  name: string;
  title?: string;
  description?: string;
  /** `spec.type` */
  type?: string;
  relations: { type: string; targetRef: string }[];
}

/** A decision record and the entities it is a decision for. @public */
export interface GraphDecision {
  ref: string;
  decides: string[];
}

/** A System, what is in it, and what its members relate to outside it. @public */
export interface SystemGraph {
  system: GraphEntity;
  members: GraphEntity[];
  /** entities of other systems that a member relates to */
  neighbours: GraphEntity[];
  decisions: GraphDecision[];
}

/** A Domain and the Systems in it with their members. @public */
export interface DomainGraph {
  domain: GraphEntity;
  systems: { system: GraphEntity; members: GraphEntity[] }[];
  decisions: GraphDecision[];
}

const MAX_TEXT = 300;

/** A string of Topologue's language: quoted, so a quote, a newline or a brace in a name stays text. */
const quote = (text: string | undefined): string => {
  const flat = (text ?? '')
    .replace(/\r\n|\r|\n/g, '\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f\u2028\u2029]/g, ' ');
  const cut = flat.length > MAX_TEXT ? `${flat.slice(0, MAX_TEXT - 1)}…` : flat;
  return `"${cut
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')}"`;
};

const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9_-]/g, '-');

/** Gives each reference an id of its kind and name, and tells two that would be the same apart. */
function idsOf(entities: GraphEntity[]): Map<string, string> {
  const ids = new Map<string, string>();
  const taken = new Set<string>();
  for (const e of [...entities].sort((a, b) => a.ref.localeCompare(b.ref))) {
    const base = slug(`${e.kind}-${e.name}`);
    let id = base;
    for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
    taken.add(id);
    ids.set(e.ref, id);
  }
  return ids;
}

/** The id of the view that the text of a System or a Domain draws. @public */
export const diagramViewId = (kind: 'system' | 'domain', name: string) =>
  `${slug(name)}-${kind === 'system' ? 'containers' : 'landscape'}`;

const byRef = (a: { ref: string }, b: { ref: string }) =>
  a.ref.localeCompare(b.ref);

const LABELS: Record<string, string> = {
  dependsOn: 'depends on',
  providesApi: 'provides',
  consumesApi: 'consumes',
};

const shapeOf = (kind: string) =>
  kind === 'resource' ? 'datastore' : 'container';

const decisionBlocks = (
  decisions: GraphDecision[],
  pathOf: (ref: string) => string | undefined,
): string[] =>
  [...decisions].sort(byRef).flatMap(d => {
    const paths = [
      ...new Set(
        d.decides.flatMap(ref => {
          const path = pathOf(ref);
          return path ? [path] : [];
        }),
      ),
    ].sort((a, b) => a.localeCompare(b, 'en'));
    return paths.length
      ? [`decision ${quote(d.ref)} {\n  affects [${paths.join(', ')}]\n}\n`]
      : [];
  });

/**
 * The workspace text of a System: its members, the relations between them and to what lies outside, and the decisions
 * that decide them (TOPO-CAT-1, -2, -4). The same graph always gives the same text.
 * @public
 */
export function systemToTopo(graph: SystemGraph): string {
  const { system } = graph;
  const members = [...graph.members].sort(byRef);
  const neighbours = [...graph.neighbours].sort(byRef);
  const ids = idsOf([system, ...members, ...neighbours]);
  const systemId = ids.get(system.ref)!;
  const title = system.title ?? system.name;
  const pathOf = (ref: string) => {
    if (members.some(m => m.ref === ref)) return `${systemId}.${ids.get(ref)}`;
    return neighbours.some(n => n.ref === ref) ? ids.get(ref) : undefined;
  };
  const lines = [`workspace catalog-${slug(system.name)} ${quote(title)}`, ''];
  lines.push(
    `system ${systemId} ${quote(title)}${
      system.description ? ` ${quote(system.description)}` : ''
    } {`,
  );
  for (const m of members) {
    lines.push(
      `  ${shapeOf(m.kind)} ${ids.get(m.ref)} ${quote(m.title ?? m.name)}${
        m.description ? ` ${quote(m.description)}` : ''
      }${m.type ? `\n    technology ${quote(m.type)}` : ''}`,
    );
  }
  lines.push('}', '');
  for (const n of neighbours) {
    lines.push(`external ${ids.get(n.ref)} ${quote(n.title ?? n.name)}`);
  }
  if (neighbours.length) lines.push('');
  const seen = new Set<string>();
  for (const m of members) {
    for (const r of m.relations) {
      const label = LABELS[r.type];
      const to = pathOf(r.targetRef);
      const line = `${pathOf(m.ref)} -> ${to} ${quote(label)}`;
      if (label && to && !seen.has(line)) {
        seen.add(line);
        lines.push(line);
      }
    }
  }
  if (seen.size) lines.push('');
  lines.push(...decisionBlocks(graph.decisions, pathOf));
  lines.push(
    `view ${diagramViewId('system', system.name)} ${quote(
      `${title}: containers`,
    )} {`,
    '  type container',
    `  scope ${systemId}`,
    '}',
    '',
  );
  return lines.join('\n');
}

/**
 * The workspace text of a Domain: its Systems, one connection from a System to another for the relations that cross
 * between them with the number they stand for, and the decisions that decide what is in them (TOPO-CAT-3, -4).
 * @public
 */
export function domainToTopo(graph: DomainGraph): string {
  const { domain } = graph;
  const systems = [...graph.systems].sort((a, b) =>
    a.system.ref.localeCompare(b.system.ref),
  );
  const ids = idsOf(systems.map(s => s.system));
  const title = domain.title ?? domain.name;
  const owner = new Map<string, string>();
  for (const { system, members } of systems) {
    for (const m of members) owner.set(m.ref, system.ref);
  }
  const lines = [`workspace catalog-${slug(domain.name)} ${quote(title)}`, ''];
  for (const { system } of systems) {
    lines.push(
      `system ${ids.get(system.ref)} ${quote(system.title ?? system.name)}${
        system.description ? ` ${quote(system.description)}` : ''
      }`,
    );
  }
  lines.push('');
  const counts = new Map<string, number>();
  for (const { system, members } of systems) {
    for (const m of members) {
      for (const r of m.relations) {
        const to = owner.get(r.targetRef);
        if (LABELS[r.type] && to && to !== system.ref) {
          const key = `${ids.get(system.ref)} -> ${ids.get(to)}`;
          counts.set(key, (counts.get(key) ?? 0) + 1);
        }
      }
    }
  }
  for (const [key, n] of [...counts].sort(([a], [b]) =>
    a.localeCompare(b, 'en'),
  )) {
    lines.push(`${key} ${quote(`${n} ${n === 1 ? 'relation' : 'relations'}`)}`);
  }
  if (counts.size) lines.push('');
  lines.push(
    ...decisionBlocks(graph.decisions, ref => {
      const system = owner.get(ref);
      return system && ids.get(system);
    }),
  );
  lines.push(
    `view ${diagramViewId('domain', domain.name)} ${quote(
      `${title}: landscape`,
    )} {`,
    '  type landscape',
    '}',
    '',
  );
  return lines.join('\n');
}
