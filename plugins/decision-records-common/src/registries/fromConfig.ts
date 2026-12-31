import { InputError } from '@backstage/errors';
import type { DecisionKind } from '../kinds/constants';
import { LifecycleRegistry } from '../lifecycle/registry';
import type { Lifecycle } from '../lifecycle/types';
import { TemplateRegistry } from '../templates/registry';
import type { TemplateDefinition } from '../templates/types';

/** The `decisionRecords` settings that choose lifecycles and templates (ADR018, CNV-VOC-1). @public */
export interface RegistriesConfig {
  lifecycles?: unknown[];
  templates?: unknown[];
  defaults?: {
    lifecycles?: Partial<Record<DecisionKind, string>>;
    templates?: Partial<Record<DecisionKind, string>>;
    /** a template id to the id of the lifecycle that reads its records' status, in place of the template's own */
    templateLifecycles?: Record<string, string>;
  };
}

/** The lifecycles and templates in force, and the template each kind starts from. @public */
export interface Registries {
  lifecycles: LifecycleRegistry;
  templates: TemplateRegistry;
  defaultTemplates: Partial<Record<DecisionKind, string>>;
}

const KINDS: DecisionKind[] = ['ADR', 'RFC'];

/**
 * Gives templates the lifecycle that configuration names (COM-REG-6). A template, a lifecycle or a pairing of two kinds
 * that does not exist stops the start, as every other bad registry entry does (COM-REG-3). @public
 */
export function applyTemplateLifecycles(
  templates: TemplateRegistry,
  lifecycles: LifecycleRegistry,
  map: Record<string, string>,
): void {
  for (const [templateId, lifecycleId] of Object.entries(map)) {
    const t = templates.get(templateId);
    if (!t) throw new InputError(`Template "${templateId}" is not registered`);
    const l = lifecycles.get(lifecycleId);
    if (!l)
      throw new InputError(`Lifecycle "${lifecycleId}" is not registered`);
    if (l.kind !== t.kind)
      throw new InputError(
        `Lifecycle "${lifecycleId}" is an ${l.kind} lifecycle, and "${templateId}" is an ${t.kind} template`,
      );
    templates.setDefaultLifecycle(templateId, lifecycleId);
  }
}

/**
 * Builds the registries from the built-ins plus what configuration adds, and applies the configured defaults.
 * Throws on anything invalid, so a bad configuration stops startup. @public
 */
export function registriesFromConfig(config: RegistriesConfig): Registries {
  const lifecycles = new LifecycleRegistry();
  for (const l of config.lifecycles ?? []) lifecycles.register(l as Lifecycle);
  const templates = new TemplateRegistry();
  for (const t of config.templates ?? []) {
    templates.register({
      source: 'custom',
      ...(t as object),
    } as TemplateDefinition);
  }
  for (const kind of KINDS) {
    const id = config.defaults?.lifecycles?.[kind];
    if (id) lifecycles.setDefault(kind, id);
  }
  const defaultTemplates: Partial<Record<DecisionKind, string>> = {};
  for (const kind of KINDS) {
    const id = config.defaults?.templates?.[kind];
    if (!id) continue;
    const t = templates.get(id);
    if (!t) throw new InputError(`Template "${id}" is not registered`);
    if (t.kind !== kind)
      throw new InputError(`Template "${id}" is not an ${kind} template`);
    defaultTemplates[kind] = id;
  }
  applyTemplateLifecycles(
    templates,
    lifecycles,
    config.defaults?.templateLifecycles ?? {},
  );
  return { lifecycles, templates, defaultTemplates };
}
