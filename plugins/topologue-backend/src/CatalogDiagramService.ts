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

import type { BackstageCredentials } from '@backstage/backend-plugin-api';
import type { Entity } from '@backstage/catalog-model';
import { stringifyEntityRef } from '@backstage/catalog-model';
import type { CatalogService } from '@backstage/plugin-catalog-node';
import {
  diagramViewId,
  domainToTopo,
  sanitiseSvg,
  systemToTopo,
  type CatalogDiagram,
  type DiagramUnavailableReason,
  type DomainGraph,
  type GraphDecision,
  type GraphEntity,
  type SystemGraph,
} from '@gpachnanda/plugin-topologue-common';
import { createHash } from 'node:crypto';

/** What the plugin uses of `@gpachnanda/topologue`: draw a workspace from text (SPEC-13 TOPO-CAT-6). */
export interface DiagramLibrary {
  render(
    source: string,
    options?: { view?: string },
  ): { ok: boolean; problems: string[]; pictures: Record<string, string> };
}

export interface CatalogDiagramOptions {
  catalog: Pick<CatalogService, 'queryEntities' | 'getEntitiesByRefs'>;
  /** gives the library, or nothing when it is not installed */
  loadLibrary: () => Promise<DiagramLibrary | undefined>;
  /** how many entities one picture holds at most */
  maxEntities: number;
}

const PAGE = 500;
const SYSTEMS_AT_ONCE = 50;
const MAX_ADRS = 1000;
const CACHE_SIZE = 100;
const MEMBER_KINDS = ['component', 'api', 'resource'];
const DRAWN_RELATIONS = ['dependsOn', 'providesApi', 'consumesApi'];
/** warnings about what a catalog cannot say (TOPO-CAT-7) */
const EXPECTED = ['[missing-decision-file]', '[missing-owner]'];
const FIELDS = [
  'kind',
  'metadata.name',
  'metadata.namespace',
  'metadata.title',
  'metadata.description',
  'spec.type',
  'relations',
];

const refOf = (e: Entity) => stringifyEntityRef(e).toLocaleLowerCase('en-US');

const graphEntity = (e: Entity): GraphEntity => ({
  ref: refOf(e),
  kind: e.kind.toLocaleLowerCase('en-US'),
  name: e.metadata.name,
  title: e.metadata.title,
  description: e.metadata.description,
  type: typeof e.spec?.type === 'string' ? e.spec.type : undefined,
  relations: (e.relations ?? []).map(r => ({
    type: r.type,
    targetRef: r.targetRef,
  })),
});

const partOf = (e: Entity, ref: string) =>
  (e.relations ?? []).some(r => r.type === 'partOf' && r.targetRef === ref);

/** Draws the System and the Domain of the catalog with Topologue (SPEC-13 §9). */
export class CatalogDiagramService {
  private library?: Promise<DiagramLibrary | undefined>;
  private readonly drawn = new Map<
    string,
    { svg?: string; problems: string[] }
  >();

  constructor(private readonly o: CatalogDiagramOptions) {}

  /** Nothing for a kind that has no diagram. Reads the catalog as `credentials` (TOPO-CAT-5). */
  async diagram(
    entity: Entity,
    credentials: BackstageCredentials,
  ): Promise<CatalogDiagram | undefined> {
    const kind = entity.kind.toLocaleLowerCase('en-US');
    if (kind === 'system') {
      const { graph, leftOut } = await this.systemGraph(entity, credentials);
      return this.draw(
        systemToTopo(graph),
        diagramViewId('system', entity.metadata.name),
        leftOut,
      );
    }
    if (kind === 'domain') {
      const { graph, leftOut } = await this.domainGraph(entity, credentials);
      return this.draw(
        domainToTopo(graph),
        diagramViewId('domain', entity.metadata.name),
        leftOut,
      );
    }
    return undefined;
  }

  /** Entities of a filter, a page at a time, up to the limit; and how many more there were. */
  private async read(
    filter: Record<string, string | string[]>,
    credentials: BackstageCredentials,
    budget: number,
  ): Promise<{ items: Entity[]; leftOut: number }> {
    const items: Entity[] = [];
    let total = 0;
    while (items.length < budget) {
      const page = await this.o.catalog.queryEntities(
        {
          filter,
          fields: FIELDS,
          orderFields: { field: 'metadata.name', order: 'asc' },
          offset: items.length,
          limit: Math.min(PAGE, budget - items.length),
        },
        { credentials },
      );
      total = page.totalItems;
      items.push(...page.items);
      if (!page.items.length || items.length >= total) break;
    }
    return { items, leftOut: Math.max(0, total - items.length) };
  }

  private async decisions(
    credentials: BackstageCredentials,
    decided: Set<string>,
  ): Promise<GraphDecision[]> {
    const { items } = await this.read({ kind: 'ADR' }, credentials, MAX_ADRS);
    return items.flatMap(adr => {
      const decides = (adr.relations ?? [])
        .filter(r => r.type === 'decisionFor' && decided.has(r.targetRef))
        .map(r => r.targetRef);
      return decides.length ? [{ ref: refOf(adr), decides }] : [];
    });
  }

  private async systemGraph(
    system: Entity,
    credentials: BackstageCredentials,
  ): Promise<{ graph: SystemGraph; leftOut: number }> {
    const systemRef = refOf(system);
    const read = await this.read(
      { kind: MEMBER_KINDS, 'spec.system': system.metadata.name },
      credentials,
      this.o.maxEntities,
    );
    const members = read.items.filter(m => partOf(m, systemRef));
    const memberRefs = new Set(members.map(refOf));
    const wanted = [
      ...new Set(
        members.flatMap(m =>
          m
            .relations!.filter(r => DRAWN_RELATIONS.includes(r.type))
            .map(r => r.targetRef),
        ),
      ),
    ].filter(ref => !memberRefs.has(ref));
    const room = Math.max(0, this.o.maxEntities - members.length);
    const fetched = room
      ? await this.o.catalog.getEntitiesByRefs(
          { entityRefs: wanted.slice(0, room), fields: FIELDS },
          { credentials },
        )
      : { items: [] };
    const neighbours = fetched.items.filter((e): e is Entity => !!e);
    const decisions = await this.decisions(
      credentials,
      new Set([systemRef, ...memberRefs]),
    );
    return {
      leftOut: read.leftOut + Math.max(0, wanted.length - room),
      graph: {
        system: graphEntity(system),
        members: members.map(graphEntity),
        neighbours: neighbours.map(graphEntity),
        decisions,
      },
    };
  }

  private async domainGraph(
    domain: Entity,
    credentials: BackstageCredentials,
  ): Promise<{ graph: DomainGraph; leftOut: number }> {
    const domainRef = refOf(domain);
    const found = await this.read(
      { kind: 'System', 'spec.domain': domain.metadata.name },
      credentials,
      this.o.maxEntities,
    );
    const systems = found.items.filter(s => partOf(s, domainRef));
    let leftOut = found.leftOut;
    const members: Entity[] = [];
    for (let i = 0; i < systems.length; i += SYSTEMS_AT_ONCE) {
      const read = await this.read(
        {
          kind: MEMBER_KINDS,
          'spec.system': systems
            .slice(i, i + SYSTEMS_AT_ONCE)
            .map(s => s.metadata.name),
        },
        credentials,
        Math.max(0, this.o.maxEntities - members.length),
      );
      members.push(...read.items);
      leftOut += read.leftOut;
    }
    const systemRefs = new Set(systems.map(refOf));
    const memberRefs = new Set(members.map(refOf));
    const decisions = await this.decisions(
      credentials,
      new Set([domainRef, ...systemRefs, ...memberRefs]),
    );
    return {
      leftOut,
      graph: {
        domain: graphEntity(domain),
        systems: systems.map(system => ({
          system: graphEntity(system),
          members: members
            .filter(m => partOf(m, refOf(system)))
            .map(graphEntity),
        })),
        decisions,
      },
    };
  }

  private load(): Promise<DiagramLibrary | undefined> {
    this.library ??= this.o.loadLibrary().catch(error => {
      this.library = undefined;
      throw error;
    });
    return this.library;
  }

  private async draw(
    text: string,
    view: string,
    leftOut: number,
  ): Promise<CatalogDiagram> {
    const base = { text, leftOut };
    let library: DiagramLibrary | undefined;
    try {
      library = await this.load();
    } catch {
      return this.unavailable(base, 'failed');
    }
    if (!library) return this.unavailable(base, 'not-installed');

    const key = createHash('sha256').update(`${view}\n${text}`).digest('hex');
    const kept = this.drawn.get(key);
    if (kept) return { ...base, ...kept, renderer: 'available' };

    let result: ReturnType<DiagramLibrary['render']>;
    try {
      result = library.render(text, { view });
    } catch {
      return this.unavailable(base, 'failed');
    }
    if (!result.ok) {
      return {
        ...this.unavailable(base, 'rejected'),
        problems: result.problems,
      };
    }
    const picture = result.pictures[`${view}.svg`];
    const answer = {
      svg:
        picture === undefined ? undefined : sanitiseSvg(picture) || undefined,
      problems: result.problems.filter(
        p => !EXPECTED.some(code => p.includes(code)),
      ),
    };
    if (this.drawn.size >= CACHE_SIZE) {
      this.drawn.delete(this.drawn.keys().next().value!);
    }
    this.drawn.set(key, answer);
    return { ...base, ...answer, renderer: 'available' };
  }

  private unavailable(
    base: { text: string; leftOut: number },
    reason: DiagramUnavailableReason,
  ): CatalogDiagram {
    return { ...base, problems: [], renderer: 'unavailable', reason };
  }
}
