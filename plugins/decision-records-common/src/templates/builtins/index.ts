import type { TemplateDefinition } from '../types';
import { madrTemplates } from './madr';
import { otherAdrTemplates } from './others';
import { rfcTemplates } from './rfc';

/** Built-in templates. Data only (ADR007). @public */
export const BUILTIN_TEMPLATES: ReadonlyArray<TemplateDefinition> = [
  ...madrTemplates,
  ...otherAdrTemplates,
  ...rfcTemplates,
];
