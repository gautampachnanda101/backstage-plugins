import type { DecisionKind } from '../kinds/constants';

/** @public */
export function slug(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const pad4 = (n: number) => String(n).padStart(4, '0');

/** @public */
export function decisionEntityName(p: {
  repoSlug: string;
  scopeId: string;
  kind: DecisionKind;
  number?: number;
  fileStem: string;
  id?: string;
  hash: (s: string) => string;
}): string {
  const raw = p.id
    ? slug(p.id)
    : slug(
        `${p.repoSlug}-${p.scopeId === 'default' ? '' : `${p.scopeId}-`}${
          p.kind
        }-${p.number ? pad4(p.number) : p.fileStem}`,
      );
  const name = raw || 'record';
  if (name.length <= 63) {
    return name;
  }
  return `${name.slice(0, 54).replace(/-+$/, '')}-${p.hash(name).slice(0, 8)}`;
}
