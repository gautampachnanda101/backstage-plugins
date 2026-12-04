import { decisionRecordsPermissions } from './permissions';
import * as p from './permissions';

describe('permissions', () => {
  it('T-COM-PERM-1 each permission has the documented name and attributes', () => {
    expect(p.decisionRecordCreatePermission).toMatchObject({
      name: 'decisionRecords.record.create',
      attributes: { action: 'create' },
    });
    expect(p.decisionRecordUpdatePermission).toMatchObject({
      name: 'decisionRecords.record.update',
      attributes: { action: 'update' },
      resourceType: 'catalog-entity',
    });
    expect(p.decisionRecordPublishPermission).toMatchObject({
      name: 'decisionRecords.record.publish',
      resourceType: 'catalog-entity',
    });
    expect(p.decisionDraftReadPermission).toMatchObject({
      name: 'decisionRecords.draft.read',
      attributes: { action: 'read' },
    });
    expect(p.decisionTemplateManagePermission.name).toBe(
      'decisionRecords.template.manage',
    );
    expect(p.decisionLifecycleManagePermission.name).toBe(
      'decisionRecords.lifecycle.manage',
    );
    expect(p.decisionOrgManagePermission.name).toBe(
      'decisionRecords.org.manage',
    );
    expect(p.decisionMetricsReadPermission).toMatchObject({
      name: 'decisionRecords.metrics.read',
      attributes: { action: 'read' },
    });
    expect(p.decisionAdminPermission.name).toBe('decisionRecords.admin');
  });

  it('T-COM-PERM-2 exports all nine without duplicates', () => {
    expect(decisionRecordsPermissions).toHaveLength(9);
    expect(new Set(decisionRecordsPermissions.map(x => x.name)).size).toBe(9);
  });
});
