import { createPermission } from '@backstage/plugin-permission-common';
import { z } from 'zod';

/** The kinds of unit in the tree, from the widest to the narrowest. @public */
export const ORG_UNIT_TYPES = ['org', 'sub-org', 'team'] as const;

/** One node of the organisation tree. @public */
export interface OrgUnit {
  id: string;
  name: string;
  parentId?: string;
  type: (typeof ORG_UNIT_TYPES)[number];
  /** Free-form settings other plugins keep on a unit; this plugin stores them and never reads them. */
  settings?: Record<string, unknown>;
}

/** A unit as the API returns it, with where it was defined: `config` units cannot be edited in the UI. @public */
export type OrgUnitView = OrgUnit & { source: 'config' | 'db' };

const NAME = /^[a-z0-9]([-a-z0-9_.]{0,61}[a-z0-9])?$/;

/** True for a valid unit id: a catalog entity name (lower-case letters, digits, `-`, `_`, `.`). @public */
export function isValidOrgUnitId(id: string): boolean {
  return NAME.test(id);
}

const settingsSchema = z
  .record(z.unknown())
  .refine(v => JSON.stringify(v).length <= 10_000, 'settings are too large');

/** Validates the body of a create request. @public */
export const orgUnitCreateSchema = z
  .object({
    id: z.string().refine(isValidOrgUnitId, {
      message:
        'Org unit id must be a valid catalog name (lower-case letters, digits, - _ .)',
    }),
    name: z.string().trim().min(1, 'Org unit name is required').max(200),
    type: z.enum(ORG_UNIT_TYPES),
    parentId: z.string().optional(),
    settings: settingsSchema.optional(),
  })
  .strict();

/** Validates the body of an update request; `parentId: null` moves a unit to the top level. @public */
export const orgUnitPatchSchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    type: z.enum(ORG_UNIT_TYPES).optional(),
    parentId: z.string().nullable().optional(),
    settings: settingsSchema.optional(),
  })
  .strict();

/** Permission to create, change and delete org units. @public */
export const orgUnitManagePermission = createPermission({
  name: 'orgUnits.manage',
  attributes: {},
});

/** Every permission this plugin family defines. @public */
export const orgUnitsPermissions = [orgUnitManagePermission];
