import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { decisionAuthoringScmExtensionPoint } from '@gautampachnanda101/plugin-decision-records-node';
import { createAuthoringProviders } from './authoring';

/**
 * Gives the decision-records backend the providers it opens pull requests with (T-SCM-GH-13): GitHub, with the
 * optional authoring App in `decisionRecords.authoring.github.app`, and in development the local checkouts.
 * @public
 */
export const decisionRecordsAuthoringModule = createBackendModule({
  pluginId: 'decision-records',
  moduleId: 'authoring-scm',
  register(env) {
    env.registerInit({
      deps: {
        config: coreServices.rootConfig,
        scm: decisionAuthoringScmExtensionPoint,
      },
      async init({ config, scm }) {
        for (const provider of createAuthoringProviders({
          config,
          env: process.env.NODE_ENV,
          cwd: process.cwd(),
        })) {
          scm.addScmProvider(provider);
        }
      },
    });
  },
});
