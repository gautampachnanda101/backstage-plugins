import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { LocalScmProvider } from '@backstage-community/plugin-catalog-backend-module-decision-records';
import { decisionAuthoringScmExtensionPoint } from '@backstage-community/plugin-decision-records-node';
import { resolve } from 'node:path';

/**
 * Demo only: lets "propose a decision" write pull requests to disk, next to the demo checkouts, instead of to GitHub.
 * Enabled by `decisionRecords.dev.localRepos`; never in production.
 */
export const localScmModule = createBackendModule({
  pluginId: 'decision-records',
  moduleId: 'local-scm',
  register(env) {
    env.registerInit({
      deps: {
        config: coreServices.rootConfig,
        scm: decisionAuthoringScmExtensionPoint,
      },
      async init({ config, scm }) {
        const local = config.getOptionalConfig(
          'decisionRecords.dev.localRepos',
        );
        if (!local?.getOptionalBoolean('enabled')) return;
        if (process.env.NODE_ENV === 'production') return;
        scm.addScmProvider(
          new LocalScmProvider({
            root: resolve(local.getString('root')),
            outDir: resolve(local.getString('outDir')),
            salt: 'demo',
            hostAlias: local.getOptionalString('hostAlias'),
          }),
        );
      },
    });
  },
});
