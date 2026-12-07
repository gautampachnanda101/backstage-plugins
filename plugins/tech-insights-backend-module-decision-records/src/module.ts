import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { techInsightsFactRetrieversExtensionPoint } from '@backstage-community/plugin-tech-insights-node';
import { createDecisionFactRetriever } from './factRetriever';
import { createRepositoryFactRetriever } from './repositoryFactRetriever';

/**
 * Adds the `decisionRecordsFactRetriever` and the `repositoryFactRetriever` to Tech Insights. Enable it under `techInsights.factRetrievers` like any other,
 * then write checks on its facts.
 * @public
 */
export const techInsightsModuleDecisionRecords = createBackendModule({
  pluginId: 'tech-insights',
  moduleId: 'decision-records',
  register(reg) {
    reg.registerInit({
      deps: {
        retrievers: techInsightsFactRetrieversExtensionPoint,
        config: coreServices.rootConfig,
      },
      async init({ retrievers, config }) {
        retrievers.addFactRetrievers({
          decisionRecordsFactRetriever: createDecisionFactRetriever({
            staleProposalDays:
              config.getOptionalNumber(
                'decisionRecords.metrics.staleProposalDays',
              ) ?? 30,
          }),
          repositoryFactRetriever: createRepositoryFactRetriever({}),
        });
      },
    });
  },
});
