import type { OrgUnitSettings } from './settings/types';

/** A node of the org tree, emitted as a catalog Group (ADR006). @public */
export interface OrgUnit {
  id: string;
  name: string;
  parentId?: string;
  type: 'org' | 'sub-org' | 'team';
  settings?: OrgUnitSettings;
  /** true when a YAML-defined Group with the same name exists (YAML wins) */
  shadowed?: boolean;
}

/** Maps repositories or files to an org unit (SPEC-03 CAT-ORGMAP). @public */
export interface OrgRule {
  id: string;
  unitId: string;
  kind:
    | 'central-path'
    | 'github-topic'
    | 'gitlab-group'
    | 'bitbucket-project'
    | 'azure-project';
  value: string;
  priority: number;
}

/** Read-only view of the org tree; implemented over HTTP in the catalog module (ADR020). @public */
export interface OrgDirectory {
  listOrgUnits(): Promise<OrgUnit[]>;
  listOrgRules(): Promise<OrgRule[]>;
}
