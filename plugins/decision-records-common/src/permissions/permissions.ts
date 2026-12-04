import { createPermission } from '@backstage/plugin-permission-common';

/** @public */
export const decisionRecordCreatePermission = createPermission({
  name: 'decisionRecords.record.create',
  attributes: { action: 'create' },
});
/** @public */
export const decisionRecordUpdatePermission = createPermission({
  name: 'decisionRecords.record.update',
  attributes: { action: 'update' },
  resourceType: 'catalog-entity',
});
/** @public */
export const decisionRecordPublishPermission = createPermission({
  name: 'decisionRecords.record.publish',
  attributes: {},
  resourceType: 'catalog-entity',
});
/** @public */
export const decisionDraftReadPermission = createPermission({
  name: 'decisionRecords.draft.read',
  attributes: { action: 'read' },
});
/** @public */
export const decisionTemplateManagePermission = createPermission({
  name: 'decisionRecords.template.manage',
  attributes: {},
});
/** @public */
export const decisionLifecycleManagePermission = createPermission({
  name: 'decisionRecords.lifecycle.manage',
  attributes: {},
});
/** @public */
export const decisionOrgManagePermission = createPermission({
  name: 'decisionRecords.org.manage',
  attributes: {},
});
/** @public */
export const decisionMetricsReadPermission = createPermission({
  name: 'decisionRecords.metrics.read',
  attributes: { action: 'read' },
});
/** @public */
export const decisionAdminPermission = createPermission({
  name: 'decisionRecords.admin',
  attributes: {},
});

/** @public */
export const decisionRecordsPermissions = [
  decisionRecordCreatePermission,
  decisionRecordUpdatePermission,
  decisionRecordPublishPermission,
  decisionDraftReadPermission,
  decisionTemplateManagePermission,
  decisionLifecycleManagePermission,
  decisionOrgManagePermission,
  decisionMetricsReadPermission,
  decisionAdminPermission,
];
