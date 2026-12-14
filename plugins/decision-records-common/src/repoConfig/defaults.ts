import type { DecisionKind } from '../kinds/constants';
import { slug } from '../naming/entityName';
import type { RepoConfig, RepoScope } from './schema';

/** @public */
export const REPO_CONFIG_PATHS: ReadonlyArray<string> = [
  '.backstage/decisions.yaml',
  '.backstage/decisions.yml',
  'decisions.yaml',
];

/** @public */
export const DEFAULT_SCOPES: ReadonlyArray<{
  kind: DecisionKind;
  path: string;
}> = [
  { kind: 'ADR', path: 'docs/adr' },
  { kind: 'ADR', path: 'doc/adr' },
  { kind: 'ADR', path: 'docs/decisions' },
  { kind: 'ADR', path: 'docs/architecture/decisions' },
  { kind: 'ADR', path: 'adr' },
  { kind: 'ADR', path: 'decisions' },
  { kind: 'RFC', path: 'rfcs' },
  { kind: 'RFC', path: 'docs/rfcs' },
  { kind: 'RFC', path: 'rfc' },
];

const EXCLUDED = new Set(['readme.md', 'index.md']);
// the template of a repository: `template.md`, `adr-template.md`, `adr000-template.md`, `0000-template.md`. A decision whose
// name only ends in "template" (`use-template.md`) is still a decision (COM-CFG-6).
const TEMPLATE = /^(?:(?:adr|rfc|decision|record|keep)?\d*[-_.])?template\.md$/;

/** @public */
export function isRecordFile(path: string): boolean {
  const base = path.split('/').pop()!.toLowerCase(); // split always yields one element
  return base.endsWith('.md') && !EXCLUDED.has(base) && !TEMPLATE.test(base);
}

/** Scopes of a repo: the configured ones, or the defaults (all with id "default"). @public */
export function resolveScopes(config: RepoConfig | undefined): RepoScope[] {
  if (!config?.records?.length) {
    return DEFAULT_SCOPES.map(s => ({
      id: 'default',
      kind: s.kind,
      path: s.path,
      numbering: 'sequential',
      numberingScope: 'scope',
    }));
  }
  return config.records.map(r => ({ ...r, id: r.id ?? slug(r.path) }));
}

/** COM-CFG-7 @public */
export function effectiveLocation(
  config: RepoConfig | undefined,
): 'central' | 'service' {
  if (config?.location) {
    return config.location;
  }
  const orgs = new Set((config?.records ?? []).map(r => r.org).filter(Boolean));
  return orgs.size >= 2 ? 'central' : 'service';
}
