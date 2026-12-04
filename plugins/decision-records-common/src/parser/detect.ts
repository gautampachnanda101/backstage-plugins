import type { DecisionKind } from '../kinds/constants';
import type { TemplateDefinition } from '../templates/types';
import type { TemplateRegistry } from '../templates/registry';

export interface Detection {
  id: string;
  confidence: number;
}

const normHeading = (h: string) =>
  h.trim().toLowerCase().replace(/:$/, '').trim();

/** Which required sections / phrases of a template are matched by the document. */
export function matchTemplate(
  t: TemplateDefinition,
  headings: Set<string>,
  bodyLower: string,
) {
  if (t.sections.length === 0) {
    const phrases = t.phrases as string[]; // the template schema guarantees phrases when there are no sections
    const found = phrases.filter(p =>
      bodyLower.includes(p.toLowerCase()),
    ).length;
    return {
      score: found / phrases.length,
      requiredMatched: found,
      found,
      total: phrases.length,
    };
  }
  const present = (s: TemplateDefinition['sections'][number]) =>
    [s.heading, ...(s.aliases ?? [])].some(h => headings.has(normHeading(h)));
  const matched = t.sections.filter(present);
  const required = t.sections.filter(s => s.required);
  const requiredMatched = required.filter(present).length;
  const reqFraction = required.length ? requiredMatched / required.length : 1;
  return {
    score: (matched.length / t.sections.length) * 0.7 + reqFraction * 0.3,
    requiredMatched,
    found: matched.length,
    total: t.sections.length,
  };
}

/** COM-PARSE-12 … COM-PARSE-15 */
export function detectTemplate(p: {
  kind: DecisionKind;
  registry: TemplateRegistry;
  headings: string[];
  bodyText: string;
  frontmatterTemplate?: string;
  templateHint?: string;
}): Detection {
  for (const id of [p.frontmatterTemplate, p.templateHint]) {
    if (id && p.registry.get(id)?.kind === p.kind) {
      return { id, confidence: 1 };
    }
  }
  const headings = new Set(p.headings.map(normHeading));
  const bodyLower = p.bodyText.toLowerCase();
  let best: { id: string; score: number; requiredMatched: number } | undefined;
  for (const t of p.registry.list({ kind: p.kind })) {
    const m = matchTemplate(t, headings, bodyLower);
    if (
      !best ||
      m.score > best.score ||
      (m.score === best.score && m.requiredMatched > best.requiredMatched)
    ) {
      best = { id: t.id, score: m.score, requiredMatched: m.requiredMatched };
    }
  }
  if (!best || best.score < 0.5) {
    return { id: 'unknown', confidence: best?.score ?? 0 };
  }
  return { id: best.id, confidence: Math.round(best.score * 100) / 100 };
}
