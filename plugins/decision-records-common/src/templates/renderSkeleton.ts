import type { TemplateDefinition } from './types';

/**
 * Logic-less rendering: replaces `{{name}}` with the variable, or '' when unknown.
 * Nothing else is interpreted, and substituted values are not re-expanded (COM-TPL-2).
 * @public
 */
export function renderSkeleton(
  t: TemplateDefinition,
  vars: Record<string, string>,
): string {
  return t.skeleton.replace(
    /\{\{([a-zA-Z][a-zA-Z0-9]*)\}\}/g,
    (_m, name: string) => vars[name] ?? '',
  );
}
