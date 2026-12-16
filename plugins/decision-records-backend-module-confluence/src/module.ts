import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { InputError } from '@backstage/errors';
import { decisionPublishersExtensionPoint } from '@gpachnanda/plugin-decision-records-node';
import { ConfluenceClient } from './client';
import { confluenceSettingsFromConfig } from './config';
import { ConfluencePublisher } from './publisher';

/**
 * Adds the Confluence publisher to the decision-records backend (SPEC-06). Add it next to
 * `@gpachnanda/plugin-decision-records-backend`; it does nothing until `decisionRecords.publishers.confluence.enabled`
 * is true.
 * @public
 */
export const decisionRecordsModuleConfluence = createBackendModule({
  pluginId: 'decision-records',
  moduleId: 'confluence',
  register(reg) {
    reg.registerInit({
      deps: {
        config: coreServices.rootConfig,
        logger: coreServices.logger,
        publishers: decisionPublishersExtensionPoint,
      },
      init: ({ config, logger, publishers }) =>
        new Promise<void>(resolve => {
          const settings = confluenceSettingsFromConfig(config);
          if (!settings?.enabled) {
            logger.info(
              'Confluence publishing is off (decisionRecords.publishers.confluence.enabled is not true).',
            );
            resolve();
            return;
          }
          if (settings.auth.kind !== 'cloud') {
            throw new InputError(
              'Confluence Data Center is not supported yet: set decisionRecords.publishers.confluence.deployment to cloud.',
            );
          }
          const token = Buffer.from(
            `${settings.auth.email}:${settings.auth.apiToken}`,
          ).toString('base64');
          publishers.addPublisher(
            new ConfluencePublisher({
              settings,
              client: new ConfluenceClient(settings.baseUrl, `Basic ${token}`),
              appBaseUrl: config.getOptionalString('app.baseUrl') ?? '',
            }),
          );
          logger.info(
            `Confluence publishing is on: ${settings.allowedSpaces.length} allowed space(s), mode ${settings.mode}.`,
          );
          resolve();
        }),
    });
  },
});
