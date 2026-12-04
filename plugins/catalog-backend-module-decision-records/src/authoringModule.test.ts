import { createBackendPlugin } from '@backstage/backend-plugin-api';
import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import {
  ScmProvider,
  decisionAuthoringScmExtensionPoint,
} from '@gautampachnanda101/plugin-decision-records-node';
import feature, { decisionRecordsFeatures } from './index';
import { loadDecisionRecordsFeatures } from './feature';
import { catalogModuleDecisionRecords } from './module';
import { decisionRecordsAuthoringModule } from './authoringModule';

describe('decisionRecordsAuthoringModule', () => {
  it('T-SCM-GH-13 gives the decision-records backend its GitHub provider', async () => {
    const seen: ScmProvider[] = [];
    const target = createBackendPlugin({
      pluginId: 'decision-records',
      register(env) {
        env.registerExtensionPoint(decisionAuthoringScmExtensionPoint, {
          addScmProvider: p => {
            seen.push(p);
          },
        });
        env.registerInit({ deps: {}, async init() {} });
      },
    });
    await startTestBackend({
      features: [
        target,
        decisionRecordsAuthoringModule,
        mockServices.rootConfig.factory({
          data: {
            integrations: { github: [{ host: 'github.com' }] },
            decisionRecords: { privacy: { identitySalt: 'unit-test-salt' } },
          },
        }),
      ],
    });
    expect(seen.map(p => p.constructor.name)).toEqual(['GithubScmProvider']);
  });

  it('one line in the backend installs reading and authoring together', () => {
    expect(decisionRecordsFeatures).toEqual([
      catalogModuleDecisionRecords,
      decisionRecordsAuthoringModule,
    ]);
    expect(loadDecisionRecordsFeatures()).toBe(decisionRecordsFeatures);
    expect(feature).toBeDefined();
  });
});
