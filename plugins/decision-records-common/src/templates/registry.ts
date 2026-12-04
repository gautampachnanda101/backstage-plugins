import { InputError } from '@backstage/errors';
import type { DecisionKind } from '../kinds/constants';
import { BUILTIN_TEMPLATES } from './builtins';
import { templateSchema } from './schema';
import type { TemplateDefinition } from './types';

/** @public */
export class TemplateRegistry {
  private readonly byId = new Map<string, TemplateDefinition>();

  constructor(
    templates: ReadonlyArray<TemplateDefinition> = BUILTIN_TEMPLATES,
  ) {
    for (const t of templates) {
      this.register(t);
    }
  }

  register(t: TemplateDefinition): void {
    const parsed = templateSchema.safeParse(t);
    if (!parsed.success) {
      throw new InputError(
        `Invalid template "${t.id}": ${parsed.error.issues
          .map(i => i.message)
          .join('; ')}`,
      );
    }
    if (this.byId.has(t.id)) {
      throw new InputError(`Template "${t.id}" is already registered`);
    }
    this.byId.set(t.id, t);
  }

  get(id: string): TemplateDefinition | undefined {
    return this.byId.get(id);
  }

  list(filter?: { kind?: DecisionKind }): TemplateDefinition[] {
    return [...this.byId.values()].filter(
      t => !filter?.kind || t.kind === filter.kind,
    );
  }
}
