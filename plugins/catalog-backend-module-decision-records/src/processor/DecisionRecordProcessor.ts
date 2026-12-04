import {
  CompoundEntityRef,
  Entity,
  getCompoundEntityRef,
  parseEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import {
  CatalogProcessor,
  CatalogProcessorEmit,
  LocationSpec,
  processingResult,
} from '@backstage/plugin-catalog-node';
import {
  DECISION_API_VERSION,
  DecisionRecordEntity,
  LABEL_STATUS,
  LABEL_STATUS_CATEGORY,
  LifecycleRegistry,
  RELATION_DECISION_FOR,
  RELATION_HAS_DECISION,
  RELATION_HAS_RECORD,
  RELATION_IMPLEMENTED_BY,
  RELATION_IMPLEMENTS,
  RELATION_PART_OF_ORG,
  RELATION_RELATES_TO,
  RELATION_SUPERSEDED_BY,
  RELATION_SUPERSEDES,
  RecordWarning,
  adrEntitySchema,
  isDecisionRecordEntity,
  rfcEntitySchema,
} from '@backstage-community/plugin-decision-records-common';
import {
  entityKindSchemaValidator,
  RELATION_OWNED_BY,
  RELATION_OWNER_OF,
} from '@backstage/catalog-model';

const NAME_PART = /^[A-Za-z0-9]([-_.]?[A-Za-z0-9])*$/;
const validators = {
  ADR: entityKindSchemaValidator(adrEntitySchema),
  RFC: entityKindSchemaValidator(rfcEntitySchema),
} as const;

/** Options of {@link DecisionRecordProcessor}. @public */
export interface DecisionRecordProcessorOptions {
  lifecycles: LifecycleRegistry;
  /** when set, tags outside the list produce an UNKNOWN_TAG warning */
  taxonomy?: string[];
}

function parseRef(
  value: string,
  entity: Entity,
  defaultKind?: string,
): CompoundEntityRef | undefined {
  try {
    const ref = parseEntityRef(value, {
      defaultKind,
      defaultNamespace: entity.metadata.namespace ?? 'default',
    });
    const ok =
      ref.kind !== 'path' &&
      NAME_PART.test(ref.kind) &&
      NAME_PART.test(ref.name) &&
      NAME_PART.test(ref.namespace);
    return ok ? ref : undefined;
  } catch {
    return undefined;
  }
}

/** Validates ADR/RFC entities and emits their relations (SPEC-03 §9). Broken links never fail an entity (ADR003). @public */
export class DecisionRecordProcessor implements CatalogProcessor {
  constructor(private readonly options: DecisionRecordProcessorOptions) {}

  getProcessorName(): string {
    return 'DecisionRecordProcessor';
  }

  async validateEntityKind(entity: Entity): Promise<boolean> {
    if (
      entity.apiVersion !== DECISION_API_VERSION ||
      (entity.kind !== 'ADR' && entity.kind !== 'RFC')
    ) {
      return false;
    }
    return Boolean(validators[entity.kind](entity));
  }

  async preProcessEntity(
    entity: Entity,
    _location: LocationSpec,
    _emit: CatalogProcessorEmit,
    _originLocation: LocationSpec,
  ): Promise<Entity> {
    if (!isDecisionRecordEntity(entity)) return entity;
    const spec = { ...entity.spec };
    const warnings: RecordWarning[] = [...(spec.warnings ?? [])];
    let labels = entity.metadata.labels;
    let changed = false;

    const lifecycle = this.options.lifecycles.get(spec.lifecycle);
    if (!lifecycle) {
      warnings.push({
        code: 'UNKNOWN_LIFECYCLE',
        message: `lifecycle "${spec.lifecycle}" is not registered`,
      });
      changed = true;
    } else {
      const status = lifecycle.statuses.find(s => s.id === spec.status);
      if (!status) {
        const initial = lifecycle.statuses.find(
          s => s.id === lifecycle.initial,
        )!; // lifecycleSchema guarantees it
        warnings.push({
          code: 'UNKNOWN_STATUS',
          message: `status "${spec.status}" is not part of lifecycle "${lifecycle.id}"`,
        });
        spec.status = initial.id;
        spec.statusCategory = initial.category;
        labels = {
          ...labels,
          [LABEL_STATUS]: initial.id,
          [LABEL_STATUS_CATEGORY]: initial.category,
        };
        changed = true;
      } else if (status.category !== spec.statusCategory) {
        spec.statusCategory = status.category;
        labels = { ...labels, [LABEL_STATUS_CATEGORY]: status.category };
        changed = true;
      }
    }
    const { taxonomy } = this.options;
    for (const tag of taxonomy ? entity.metadata.tags ?? [] : []) {
      if (!taxonomy!.includes(tag)) {
        // taxonomy is defined inside this loop's guard
        warnings.push({
          code: 'UNKNOWN_TAG',
          message: `tag "${tag}" is not in the configured taxonomy`,
        });
        changed = true;
      }
    }
    if (!changed) return entity;
    if (warnings.length) spec.warnings = warnings;
    return {
      ...entity,
      metadata: { ...entity.metadata, labels },
      spec,
    } as DecisionRecordEntity;
  }

  async postProcessEntity(
    entity: Entity,
    _location: LocationSpec,
    emit: CatalogProcessorEmit,
  ): Promise<Entity> {
    if (!isDecisionRecordEntity(entity)) return entity;
    const self = getCompoundEntityRef(entity);
    const seen = new Set<string>();
    const link = (
      value: string | undefined,
      forward: string,
      reverse: string,
      defaultKind?: string,
    ) => {
      const target = value ? parseRef(value, entity, defaultKind) : undefined;
      if (!target) return;
      for (const [type, source, to] of [
        [forward, self, target],
        [reverse, target, self],
      ] as const) {
        const key = `${type}|${stringifyEntityRef(source)}|${stringifyEntityRef(
          to,
        )}`;
        if (!seen.has(key)) {
          seen.add(key);
          emit(processingResult.relation({ source, target: to, type }));
        }
      }
    };
    const s = entity.spec;
    link(s.owner, RELATION_OWNED_BY, RELATION_OWNER_OF, 'group');
    link(s.org, RELATION_PART_OF_ORG, RELATION_HAS_RECORD, 'group');
    for (const v of s.decisionFor ?? [])
      link(v, RELATION_DECISION_FOR, RELATION_HAS_DECISION);
    for (const v of s.supersedes ?? [])
      link(v, RELATION_SUPERSEDES, RELATION_SUPERSEDED_BY);
    for (const v of s.supersededBy ?? [])
      link(v, RELATION_SUPERSEDED_BY, RELATION_SUPERSEDES);
    for (const v of s.relatesTo ?? [])
      link(v, RELATION_RELATES_TO, RELATION_RELATES_TO);
    link(s.implementsRfc, RELATION_IMPLEMENTS, RELATION_IMPLEMENTED_BY);
    return entity;
  }
}
