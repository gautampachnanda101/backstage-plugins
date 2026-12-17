import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { InputError } from '@backstage/errors';
import { decisionPublishersExtensionPoint } from '@gpachnanda/plugin-decision-records-node';
import { OAuthClientCredentials } from './auth';
import { ConfluenceClient } from './client';
import { confluenceSettingsFromConfig, type ConfluenceAuth } from './config';
import { ConfluencePublisher } from './publisher';

const authorizationFor = (
  auth: Exclude<ConfluenceAuth, { kind: 'datacenter' }>,
) =>
  auth.kind === 'cloud-oauth'
    ? new OAuthClientCredentials(auth.clientId, auth.clientSecret)
    : `Basic ${Buffer.from(`${auth.email}:${auth.apiToken}`).toString(
        'base64',
      )}`;

/** Whether an address is missing or names the machine it is used on. */
const isThisMachine = (url: string) =>
  url === '' || /^https?:\/\/(localhost|127\.0\.0\.1)([:/]|$)/.test(url);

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
          if (settings.auth.kind === 'datacenter') {
            throw new InputError(
              'Confluence Data Center is not supported yet: set decisionRecords.publishers.confluence.deployment to cloud.',
            );
          }
          publishers.addPublisher(
            new ConfluencePublisher({
              settings,
              client: new ConfluenceClient(
                settings.apiUrl,
                authorizationFor(settings.auth),
              ),
            }),
          );
          const link =
            settings.backstageUrl ??
            config.getOptionalString('app.baseUrl') ??
            '';
          if (!isThisMachine(settings.baseUrl) && isThisMachine(link)) {
            logger.warn(
              'Published pages will link to an address that only this machine can open. Set app.baseUrl, or decisionRecords.publishers.confluence.backstageUrl, to the address readers use.',
            );
          }
          logger.info(
            `Confluence publishing is on: ${settings.allowedSpaces.length} allowed space(s), mode ${settings.mode}.`,
          );
          resolve();
        }),
    });
  },
});
