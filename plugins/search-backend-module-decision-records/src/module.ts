import {
  coreServices,
  createBackendModule,
  readSchedulerServiceTaskScheduleDefinitionFromConfig,
  type SchedulerServiceTaskScheduleDefinition,
} from '@backstage/backend-plugin-api';
import { CatalogClient } from '@backstage/catalog-client';
import { searchIndexRegistryExtensionPoint } from '@backstage/plugin-search-backend-node/alpha';
import { registriesFromConfig } from '@gpachnanda/plugin-decision-records-common';
import { retryWhenEmpty } from './retry';
import { DecisionRecordCollatorFactory, type RecordMetadata } from './collator';

/** Every 10 minutes, like Backstage's catalog collator (SRCH-COL-1), unless `decisionRecords.search.schedule` says otherwise. */
const DEFAULT_SCHEDULE: SchedulerServiceTaskScheduleDefinition = {
  frequency: { minutes: 10 },
  timeout: { minutes: 15 },
  initialDelay: { seconds: 3 },
};

/**
 * Indexes ADRs and RFCs for Backstage search with one collator (SRCH-COL-1). Add it to the backend next to the search backend.
 * @public
 */
export const searchModuleDecisionRecords = createBackendModule({
  pluginId: 'search',
  moduleId: 'decision-records',
  register(reg) {
    reg.registerInit({
      deps: {
        config: coreServices.rootConfig,
        auth: coreServices.auth,
        discovery: coreServices.discovery,
        scheduler: coreServices.scheduler,
        indexRegistry: searchIndexRegistryExtensionPoint,
      },
      async init({ config, auth, discovery, scheduler, indexRegistry }) {
        const token = async (targetPluginId: 'catalog' | 'decision-records') =>
          (
            await auth.getPluginRequestToken({
              onBehalfOf: await auth.getOwnServiceCredentials(),
              targetPluginId,
            })
          ).token;
        const metadata = async (
          refs: string[],
          text: string[],
          bearer: string,
        ): Promise<RecordMetadata[]> => {
          const q = new URLSearchParams({ refs: refs.join(',') });
          if (text.length) q.set('text', text.join(','));
          const base = await discovery.getBaseUrl('decision-records');
          const res = await fetch(`${base}/records/metadata?${q}`, {
            headers: { Authorization: `Bearer ${bearer}` },
          });
          if (!res.ok)
            throw new Error(`decision-records metadata answered ${res.status}`);
          return (await res.json()).items;
        };
        const schedule = config.has('decisionRecords.search.schedule')
          ? readSchedulerServiceTaskScheduleDefinitionFromConfig(
              config.getConfig('decisionRecords.search.schedule'),
            )
          : DEFAULT_SCHEDULE;
        const lifecycles = registriesFromConfig({
          lifecycles: config.getOptional('decisionRecords.lifecycles'),
          templates: config.getOptional('decisionRecords.templates'),
          defaults: config.getOptional('decisionRecords.defaults'),
        } as Parameters<typeof registriesFromConfig>[0]).lifecycles;
        // A fresh app indexes before the catalog has the records, so a start-up run that finds none is repeated (SRCH-COL-6)
        const attempts =
          config.getOptionalNumber(
            'decisionRecords.search.retryWhenEmpty.attempts',
          ) ?? 10;
        const intervalMs =
          (config.getOptionalNumber(
            'decisionRecords.search.retryWhenEmpty.intervalSeconds',
          ) ?? 30) * 1000;
        for (const kind of ['ADR', 'RFC'] as const) {
          const factory = new DecisionRecordCollatorFactory({
            kind,
            catalog: new CatalogClient({ discoveryApi: discovery }),
            metadata,
            token,
            lifecycles,
            now: () => new Date(),
          });
          indexRegistry.addCollator({
            schedule: retryWhenEmpty(
              scheduler.createScheduledTaskRunner(schedule),
              { attempts, intervalMs, indexed: () => factory.indexed },
            ),
            factory,
          });
        }
      },
    });
  },
});
