import type { Section } from './ast';
import type { TemplateDefinition } from '../templates/types';
import { matchTemplate } from './detect';

const MIN_CHARS = 20;
const norm = (h: string) => h.trim().toLowerCase().replace(/:$/, '').trim();
const nonSpace = (s: string) => s.replace(/\s/g, '').length;

export interface Completeness {
  value: number;
  missing: string[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** COM-PARSE-16 / COM-PARSE-17 */
export function computeCompleteness(
  template: TemplateDefinition | undefined,
  sections: Section[],
  bodyLower: string,
): Completeness {
  if (!template) {
    const withText = sections.filter(
      s => s.depth > 1 && s.text.length > 0,
    ).length;
    return { value: withText >= 2 ? 1 : 0.5, missing: [] };
  }
  if (template.sections.length === 0) {
    const m = matchTemplate(template, new Set(), bodyLower);
    return { value: round2(m.found / m.total), missing: [] };
  }
  const required = template.sections.filter(s => s.required);
  const missing: string[] = [];
  let ok = 0;
  for (const req of required) {
    const names = [req.heading, ...(req.aliases ?? [])].map(norm);
    const hit = sections.find(s => names.includes(norm(s.heading)));
    if (hit && nonSpace(hit.textWithCode) >= (req.minChars ?? MIN_CHARS)) {
      ok++;
    } else {
      missing.push(req.heading);
    }
  }
  return { value: required.length ? round2(ok / required.length) : 1, missing };
}
