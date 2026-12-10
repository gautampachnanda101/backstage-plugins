import type { Entity } from '@backstage/catalog-model';
import type { CatalogApi } from '@backstage/catalog-client';

/** The most components looked up for one record, so a domain with thousands of components stays bounded (ADR011). */
export const MAX_COMPONENTS = 200;

const FIELDS = ['kind', 'metadata', 'relations'];

const related = (e: Entity, type: string, kind: string) =>
  (e.relations ?? [])
    .filter(r => r.type === type && r.targetRef.startsWith(`${kind}:`))
    .map(r => r.targetRef);

/** Where a component's code is: the repository and, in a monorepo, the folder. */
export interface RepoRef {
  /** `host/owner/name`, the same for every component in that repository */
  key: string;
  /** the address to open, when the source location is a web address */
  url?: string;
  path?: string;
}

/** Reads `backstage.io/source-location`, else `github.com/project-slug`. No annotation means no repository. */
export function repoOf(e: Entity): RepoRef | undefined {
  const a = e.metadata.annotations ?? {};
  const loc = a['backstage.io/source-location']?.replace(/^url:/, '');
  if (loc) {
    let u: URL | undefined;
    try {
      u = new URL(loc);
    } catch {
      u = undefined;
    }
    const segs = (u?.pathname ?? '').split('/').filter(Boolean);
    if (u && (u.protocol === 'https:' || u.protocol === 'http:')) {
      if (segs.length < 2) return undefined;
      const [owner, name, ...rest] = segs;
      const repo = name.replace(/\.git$/, '');
      if (rest[0] === '-') rest.shift();
      const path =
        rest[0] === 'tree' || rest[0] === 'blob'
          ? rest.slice(2).join('/')
          : undefined;
      return {
        key: `${u.host}/${owner}/${repo}`,
        url: `${u.protocol}//${u.host}/${owner}/${repo}`,
        ...(path ? { path } : {}),
      };
    }
    // a source location that is not a web address (such as the demo's local one) is shown as text
    if (u) return { key: `${u.host}${u.pathname}`.replace(/\/+$/, '') };
  }
  const slug = a['github.com/project-slug'];
  return slug
    ? { key: `github.com/${slug}`, url: `https://github.com/${slug}` }
    : undefined;
}

export interface SubjectComponent {
  ref: string;
  name: string;
}
export interface SubjectRepository {
  key: string;
  url?: string;
  /** the components of this decision in the repository, each with its folder when it has one */
  components: Array<SubjectComponent & { path?: string }>;
}
export interface Subjects {
  /** what the record names in `decisionFor` */
  named: string[];
  repositories: SubjectRepository[];
  /** components with no source location, so no repository can be found */
  withoutRepository: SubjectComponent[];
  /** how many components the record covers in all (may exceed what was looked up) */
  componentCount: number;
  /** true when more than MAX_COMPONENTS were found and the rest were left out */
  truncated: boolean;
}

const refOf = (e: Entity) =>
  `${e.kind}:${e.metadata.namespace ?? 'default'}/${
    e.metadata.name
  }`.toLowerCase();

async function fetchAll(catalog: CatalogApi, refs: string[]) {
  if (!refs.length) return [];
  const { items } = await catalog.getEntitiesByRefs({
    entityRefs: refs,
    fields: FIELDS,
  });
  return items.filter((e): e is Entity => !!e);
}

/**
 * Follows what a record is for to the repositories behind it (MET-SUB-1 to MET-SUB-4). A system or domain stands for the
 * components inside it, an API for the component that provides it, a resource for the components that depend on it.
 * A repository is listed once, however many of the record's components it holds.
 */
export async function resolveSubjects(
  catalog: CatalogApi,
  named: string[],
): Promise<Subjects> {
  const found = await fetchAll(catalog, named);
  const domains = found.filter(e => e.kind === 'Domain');
  const systems = await fetchAll(
    catalog,
    domains.flatMap(d => related(d, 'hasPart', 'system')),
  );
  const refs = new Set<string>();
  for (const e of found) {
    if (e.kind === 'Component') refs.add(refOf(e));
    for (const r of related(e, 'hasPart', 'component')) refs.add(r);
    for (const r of related(e, 'apiProvidedBy', 'component')) refs.add(r);
    for (const r of related(e, 'dependencyOf', 'component')) refs.add(r);
  }
  for (const s of systems) {
    for (const r of related(s, 'hasPart', 'component')) refs.add(r);
  }
  const all = [...refs];
  const used = all.slice(0, MAX_COMPONENTS);
  const components = await fetchAll(catalog, used);
  const byRepo = new Map<string, SubjectRepository>();
  const withoutRepository: SubjectComponent[] = [];
  for (const c of components) {
    const ref = refOf(c);
    const comp = { ref, name: c.metadata.name };
    const repo = repoOf(c);
    if (!repo) {
      withoutRepository.push(comp);
      continue;
    }
    const entry = byRepo.get(repo.key) ?? {
      key: repo.key,
      ...(repo.url ? { url: repo.url } : {}),
      components: [],
    };
    entry.components.push({
      ...comp,
      ...(repo.path ? { path: repo.path } : {}),
    });
    byRepo.set(repo.key, entry);
  }
  return {
    named,
    repositories: [...byRepo.values()].sort((a, b) =>
      a.key.localeCompare(b.key),
    ),
    withoutRepository,
    componentCount: all.length,
    truncated: all.length > MAX_COMPONENTS,
  };
}
