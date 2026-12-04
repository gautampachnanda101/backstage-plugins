import type { DecisionKind } from '../kinds/constants';
import type { TemplateRule } from '../parser/rules';

/** @public */
export interface TemplateSection {
  heading: string;
  aliases?: string[];
  required: boolean;
  level?: 1 | 2 | 3;
  /** Minimum non-whitespace characters for the section to count as filled (default 20). */
  minChars?: number;
}

/** @public */
export interface TemplateDefinition {
  id: string;
  kind: DecisionKind;
  title: string;
  description: string;
  source: 'builtin' | 'extended' | 'custom';
  sections: TemplateSection[];
  frontmatter?: { field: string; required: boolean; description?: string }[];
  phrases?: string[];
  skeleton: string;
  statusFrom: 'frontmatter' | 'section' | 'either';
  defaultLifecycle?: string;
  /** Where records of this template live and how their files are named; the defaults are `docs/adr` or `docs/rfcs` and `{number:4}-{slug}.md`. */
  /** The type a record has when its frontmatter does not say (see `decisionRecords.rules.types`). */
  defaultType?: string;
  /** Checks this template adds, on top of the base checks every record gets. */
  rules?: TemplateRule[];
  /** Base check codes (such as `DIAGRAM_NO_ALT`) that do not apply to records of this template. */
  disabledRules?: string[];
  naming?: { directory?: string; pattern?: string };
}
