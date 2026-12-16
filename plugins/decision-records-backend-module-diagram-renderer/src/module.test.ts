import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { createBackendPlugin } from '@backstage/backend-plugin-api';
import {
  decisionRenderersExtensionPoint,
  type DiagramRenderer,
} from '@gpachnanda/plugin-decision-records-node';
import { decisionRecordsModuleDiagramRenderer } from '.';
import plugin from '.';

describe('decisionRecordsModuleDiagramRenderer', () => {
  it('T-BE-RMOD-4 registers each configured renderer with the backend plugin', async () => {
    const added: DiagramRenderer[] = [];
    await startTestBackend({
      features: [
        createBackendPlugin({
          pluginId: 'decision-records',
          register(env) {
            env.registerExtensionPoint(decisionRenderersExtensionPoint, {
              addRenderer: r => {
                added.push(r);
              },
            });
            env.registerInit({ deps: {}, init: async () => {} });
          },
        }),
        decisionRecordsModuleDiagramRenderer,
        mockServices.rootConfig.factory({
          data: {
            decisionRecords: {
              diagrams: {
                renderers: [{ id: 'kroki', url: 'http://kroki:8000' }],
              },
            },
          },
        }),
      ],
    });
    expect(added.map(r => r.id)).toEqual(['kroki']);
    expect(plugin).toBe(decisionRecordsModuleDiagramRenderer);
  });
});
