import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import {
  catalogProcessingExtensionPoint,
  catalogServiceRef,
} from '@backstage/plugin-catalog-node';
import {
  ScmProvider,
  decisionScmExtensionPoint,
} from '@gpachnanda/plugin-decision-records-node';
import { scanSoonAfterStart } from './provider/startupScan';
import { createDecisionRecordsCatalog } from './wiring';

/**
 * Catalog module that discovers ADR and RFC records in git repositories and emits them, with their
 * relations and the org tree, into the software catalog.
 * @public
 */
export const catalogModuleDecisionRecords = createBackendModule({
  pluginId: 'catalog',
  moduleId: 'decision-records',
  register(env) {
    const extraProviders: ScmProvider[] = [];
    env.registerExtensionPoint(decisionScmExtensionPoint, {
      addScmProvider: p => {
        extraProviders.push(p);
      },
    });

    env.registerInit({
      deps: {
        catalog: catalogProcessingExtensionPoint,
        config: coreServices.rootConfig,
        logger: coreServices.logger,
        scheduler: coreServices.scheduler,
        urlReader: coreServices.urlReader,
        catalogApi: catalogServiceRef,
        auth: coreServices.auth,
        discovery: coreServices.discovery,
      },
      async init({
        catalog,
        config,
        logger,
        scheduler,
        urlReader,
        catalogApi,
        auth,
        discovery,
      }) {
        const wiring = createDecisionRecordsCatalog({
          config,
          logger,
          urlReader,
          catalogApi,
          auth,
          discovery,
          fetch,
          extraProviders,
          createTaskRunner: schedule =>
            scheduler.createScheduledTaskRunner(schedule),
          env: process.env.NODE_ENV,
          cwd: process.cwd(),
        });
        await scheduler.scheduleTask({
          id: 'decision-records-org-refresh',
          frequency: { minutes: 5 },
          timeout: { minutes: 2 },
          initialDelay: { seconds: 20 },
          scope: 'global',
          fn: wiring.refreshOrgs,
        });
        catalog.addEntityProvider(wiring.entityProvider);
        catalog.addEntityProvider(wiring.orgProvider);
        if (wiring.insightsProvider) {
          catalog.addEntityProvider(wiring.insightsProvider);
        }
        catalog.addProcessor(wiring.processor);
        // Backstage remembers when the scan last ran: without this a restart waits for the next scheduled run (CAT-SCHED-1a)
        void scanSoonAfterStart({
          trigger: scheduler.triggerTask.bind(scheduler),
          id: 'decision-records-full-scan',
          delayMs: 20_000,
          retryMs: 5_000,
          attempts: 12,
          logger,
        });
      },
    });
  },
});
