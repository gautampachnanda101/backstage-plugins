import type { Lifecycle, ResolvedStatus, StatusCategory } from './types';

function normalise(raw: string): string {
  return raw
    .split('\n')[0]
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_`]/g, '')
    .trim()
    .replace(/^[\s.,;:!?-]+|[\s.,;:!?-]+$/g, '')
    .toLowerCase();
}

/**
 * Free text → a status of the given lifecycle. Never throws (COM-LIFE-6).
 * @public
 */
export function resolveStatus(
  lifecycle: Lifecycle,
  raw: string | undefined,
): ResolvedStatus {
  const text = normalise(raw ?? '');
  const initial = lifecycle.statuses.find(s => s.id === lifecycle.initial)!; // validated by lifecycleSchema
  const fallback: ResolvedStatus = {
    id: initial.id,
    label: initial.label,
    category: initial.category,
    source: 'initial',
    matched: false,
  };
  if (!text) {
    return fallback;
  }
  for (const s of lifecycle.statuses) {
    if (s.id === text || s.label.toLowerCase() === text) {
      return {
        id: s.id,
        label: s.label,
        category: s.category,
        source: 'exact',
        matched: true,
      };
    }
  }
  let best: { len: number; s: Lifecycle['statuses'][number] } | undefined;
  for (const s of lifecycle.statuses) {
    for (const cand of [
      s.id,
      s.label.toLowerCase(),
      ...(s.synonyms ?? []).map(x => x.toLowerCase()),
    ]) {
      const boundary =
        text === cand ||
        (text.startsWith(cand) && !/[a-z0-9]/.test(text[cand.length]));
      if (boundary && (!best || cand.length > best.len)) {
        best = { len: cand.length, s };
      }
    }
  }
  if (best) {
    return {
      id: best.s.id,
      label: best.s.label,
      category: best.s.category,
      source: 'synonym',
      matched: true,
    };
  }
  return fallback;
}

/** @public */
export function categoryOf(
  lifecycle: Lifecycle,
  statusId: string,
): StatusCategory | undefined {
  return lifecycle.statuses.find(s => s.id === statusId)?.category;
}

/** @public */
export function isAllowedTransition(
  lifecycle: Lifecycle,
  from: string,
  to: string,
): boolean {
  if (!lifecycle.transitions) {
    return true;
  }
  return lifecycle.transitions[from]?.includes(to) ?? false;
}
