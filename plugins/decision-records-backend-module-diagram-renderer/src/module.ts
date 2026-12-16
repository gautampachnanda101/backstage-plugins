import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { decisionRenderersExtensionPoint } from '@gpachnanda/plugin-decision-records-node';
import { renderersFromConfig } from './renderers';

/**
 * Lets the decision-records backend draw diagrams with a Kroki or PlantUML server you run (SPEC-04 §4.9).
 * It does nothing until `decisionRecords.diagrams.renderers` lists one.
 * @public
 */
export const decisionRecordsModuleDiagramRenderer = createBackendModule({
  pluginId: 'decision-records',
  moduleId: 'diagram-renderer',
  register(reg) {
    reg.registerInit({
      deps: {
        config: coreServices.rootConfig,
        logger: coreServices.logger,
        renderers: decisionRenderersExtensionPoint,
      },
      init: ({ config, logger, renderers }) =>
        new Promise<void>(resolve => {
          const found = renderersFromConfig(config, logger);
          for (const renderer of found) renderers.addRenderer(renderer);
          logger.info(`Diagram renderers in use: ${found.length}.`);
          resolve();
        }),
    });
  },
});
