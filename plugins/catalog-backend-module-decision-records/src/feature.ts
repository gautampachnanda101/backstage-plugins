import { createBackendFeatureLoader } from '@backstage/backend-plugin-api';
import { decisionRecordsAuthoringModule } from './authoringModule';
import { catalogModuleDecisionRecords } from './module';

/** What `backend.add(import('…catalog-backend-module-decision-records'))` installs: reading and authoring. @public */
export const decisionRecordsFeatures = [
  catalogModuleDecisionRecords,
  decisionRecordsAuthoringModule,
];

/**
 * One line in the backend installs both modules: the catalog module that reads records, and the module that gives
 * the decision-records backend its pull request providers.
 * @public
 */
export const loadDecisionRecordsFeatures = () => decisionRecordsFeatures;

export default createBackendFeatureLoader({
  loader: loadDecisionRecordsFeatures,
});
