import type { Entity } from '@backstage/catalog-model';
import type {
  EntityProvider,
  EntityProviderConnection,
} from '@backstage/plugin-catalog-node';
import type {
  OrgDirectory,
  OrgUnit,
} from '@gpachnanda/plugin-decision-records-node';
import { byCodeUnit } from '../scan/byCodeUnit';

const LOCATION_KEY = 'decision-records:orgs';

/** Options of {@link OrgEntityProvider}. @public */
export interface OrgEntityProviderOptions {
  directory: OrgDirectory;
  /** true when a Group with this ref already exists that this plugin does not manage (YAML wins, ADR006) */
  exists(entityRef: string): Promise<boolean>;
  logger: { warn(message: string): void };
  onShadowed?(unitId: string): void;
}

function toGroup(unit: OrgUnit, children: string[]): Entity {
  const location = `decision-records:orgs/${unit.id}`;
  return {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Group',
    metadata: {
      name: unit.id,
      title: unit.name,
      annotations: {
        'decisions.backstage.io/managed-by': 'decision-records',
        'backstage.io/managed-by-location': location,
        'backstage.io/managed-by-origin-location': location,
      },
    },
    spec: {
      type: unit.type,
      profile: { displayName: unit.name },
      ...(unit.parentId ? { parent: unit.parentId } : {}),
      children,
    },
  };
}

/** Emits UI- or config-managed org units as catalog `Group` entities (SPEC-03 §10). @public */
export class OrgEntityProvider implements EntityProvider {
  private connection?: EntityProviderConnection;

  constructor(private readonly options: OrgEntityProviderOptions) {}

  getProviderName(): string {
    return 'DecisionRecordsOrgEntityProvider';
  }

  async connect(connection: EntityProviderConnection): Promise<void> {
    this.connection = connection;
  }

  async refresh(): Promise<void> {
    if (!this.connection) return;
    let units: OrgUnit[];
    try {
      units = await this.options.directory.listOrgUnits();
    } catch (e) {
      this.options.logger.warn(
        `Could not read org units: ${(e as Error).message}`,
      );
      return;
    }
    const entities = [];
    for (const unit of units) {
      if (
        unit.shadowed ||
        (await this.options.exists(`group:default/${unit.id}`))
      ) {
        this.options.onShadowed?.(unit.id);
        continue;
      }
      const children = units
        .filter(u => u.parentId === unit.id)
        .map(u => u.id)
        .sort(byCodeUnit);
      entities.push({
        entity: toGroup(unit, children),
        locationKey: LOCATION_KEY,
      });
    }
    await this.connection.applyMutation({ type: 'full', entities });
  }
}
