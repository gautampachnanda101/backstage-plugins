import type { DecisionKind } from '../kinds/constants';
import type { TemplateDefinition } from '../templates/types';
import type { TemplateRegistry } from '../templates/registry';
import { normaliseHeading } from './headings';

export interface Detection {
  id: string;
  confidence: number;
}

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
    [s.heading, ...(s.aliases ?? [])].some(h =>
      headings.has(normaliseHeading(h)),
    );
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

/** A template has to score at least this much to be chosen (COM-PARSE-15). */
const MIN_SCORE = 0.5;

/** The best scoring template of the list; a tie goes to the one with more required sections matched (COM-PARSE-14). */
function bestMatch(
  templates: TemplateDefinition[],
  p: { headings: string[]; bodyText: string },
) {
  const headings = new Set(p.headings.map(normaliseHeading));
  const bodyLower = p.bodyText.toLowerCase();
  let best:
    | { id: string; kind: DecisionKind; score: number; requiredMatched: number }
    | undefined;
  for (const t of templates) {
    const m = matchTemplate(t, headings, bodyLower);
    if (
      !best ||
      m.score > best.score ||
      (m.score === best.score && m.requiredMatched > best.requiredMatched)
    ) {
      best = {
        id: t.id,
        kind: t.kind,
        score: m.score,
        requiredMatched: m.requiredMatched,
      };
    }
  }
  return best;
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
  const best = bestMatch(p.registry.list({ kind: p.kind }), p);
  if (!best || best.score < MIN_SCORE) {
    return { id: 'unknown', confidence: best?.score ?? 0 };
  }
  return { id: best.id, confidence: Math.round(best.score * 100) / 100 };
}

/** COM-PARSE-40: the template of another kind that the record fits, when it scores as well as a detection needs. */
export function detectOtherKind(p: {
  kind: DecisionKind;
  registry: TemplateRegistry;
  headings: string[];
  bodyText: string;
}): { id: string; kind: DecisionKind } | undefined {
  const best = bestMatch(
    p.registry.list().filter(t => t.kind !== p.kind),
    p,
  );
  return best && best.score >= MIN_SCORE
    ? { id: best.id, kind: best.kind }
    : undefined;
}
