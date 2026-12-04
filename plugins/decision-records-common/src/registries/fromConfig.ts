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
  return { lifecycles, templates, defaultTemplates };
}
