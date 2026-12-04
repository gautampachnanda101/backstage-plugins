import {
  ORG_UNIT_TYPES,
  isValidOrgUnitId,
  orgUnitCreateSchema,
  orgUnitManagePermission,
  orgUnitPatchSchema,
  orgUnitsPermissions,
} from './orgUnits';

describe('org units', () => {
  it('T-OU-COM-1 accepts catalog-style ids only', () => {
    for (const ok of ['a', 'fintech', 'pay-ments_2.x'])
      expect(isValidOrgUnitId(ok)).toBe(true);
    for (const bad of ['', 'Fin', '-a', 'a-', 'a b', 'a'.repeat(64)])
      expect(isValidOrgUnitId(bad)).toBe(false);
  });

  it('T-OU-COM-2 validates create bodies, with clear messages and no unknown fields', () => {
    expect(
      orgUnitCreateSchema.parse({ id: 'ops', name: ' Ops ', type: 'team' }),
    ).toEqual({ id: 'ops', name: 'Ops', type: 'team' });
    expect(ORG_UNIT_TYPES).toEqual(['org', 'sub-org', 'team']);
    const bad = (body: unknown) => {
      const r = orgUnitCreateSchema.safeParse(body);
      return r.success ? [] : r.error.issues.map(i => i.message);
    };
    expect(bad({ id: 'Bad', name: 'x', type: 'team' })[0]).toMatch(
      /valid catalog name/,
    );
    expect(bad({ id: 'ok', name: ' ', type: 'team' })[0]).toMatch(/required/);
    expect(bad({ id: 'ok', name: 'x', type: 'unit' }).length).toBe(1);
    expect(bad({ id: 'ok', name: 'x', type: 'team', extra: 1 }).length).toBe(1);
    expect(
      bad({
        id: 'ok',
        name: 'x',
        type: 'team',
        settings: { big: 'x'.repeat(10_001) },
      })[0],
    ).toMatch(/too large/);
  });

  it('T-OU-COM-3 validates patches, allowing a null parent', () => {
    expect(orgUnitPatchSchema.parse({ parentId: null })).toEqual({
      parentId: null,
    });
    expect(orgUnitPatchSchema.safeParse({ name: '' }).success).toBe(false);
    expect(orgUnitPatchSchema.safeParse({ nope: 1 }).success).toBe(false);
  });

  it('T-OU-COM-4 defines one permission', () => {
    expect(orgUnitManagePermission.name).toBe('orgUnits.manage');
    expect(orgUnitsPermissions).toEqual([orgUnitManagePermission]);
  });
});
