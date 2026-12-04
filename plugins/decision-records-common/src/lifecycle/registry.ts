import { InputError } from '@backstage/errors';
import type { DecisionKind } from '../kinds/constants';
import { BUILTIN_LIFECYCLES } from './builtins';
import { lifecycleSchema } from './schema';
import type { Lifecycle } from './types';

/** @public */
export class LifecycleRegistry {
  private readonly byId = new Map<string, Lifecycle>();
  private readonly defaults = new Map<DecisionKind, string>();

  constructor(lifecycles: ReadonlyArray<Lifecycle> = BUILTIN_LIFECYCLES) {
    for (const l of lifecycles) {
      this.register(l);
    }
  }

  register(l: Lifecycle): void {
    const parsed = lifecycleSchema.safeParse(l);
    if (!parsed.success) {
      throw new InputError(
        `Invalid lifecycle "${l.id}": ${parsed.error.issues
          .map(i => i.message)
          .join('; ')}`,
      );
    }
    if (this.byId.has(l.id)) {
      throw new InputError(`Lifecycle "${l.id}" is already registered`);
    }
    this.byId.set(l.id, l);
    if (!this.defaults.has(l.kind)) {
      this.defaults.set(l.kind, l.id);
    }
  }

  get(id: string): Lifecycle | undefined {
    return this.byId.get(id);
  }

  setDefault(kind: DecisionKind, id: string): void {
    const l = this.byId.get(id);
    if (!l || l.kind !== kind) {
      throw new InputError(
        `Lifecycle "${id}" is not a registered ${kind} lifecycle`,
      );
    }
    this.defaults.set(kind, id);
  }

  defaultFor(kind: DecisionKind): Lifecycle {
    return this.byId.get(this.defaults.get(kind)!)!; // registered in the constructor, kind always has a default
  }

  list(kind?: DecisionKind): Lifecycle[] {
    return [...this.byId.values()].filter(l => !kind || l.kind === kind);
  }
}
