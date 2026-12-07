import { createBackendModule } from '@backstage/backend-plugin-api';
import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { catalogProcessingExtensionPoint } from '@backstage/plugin-catalog-node';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { decisionScmExtensionPoint } from '@gpachnanda/plugin-decision-records-node';
import { catalogModuleDecisionRecords } from './module';

const data = (over: Record<string, unknown> = {}) => ({
  integrations: { github: [{ host: 'github.com' }] },
  decisionRecords: { privacy: { identitySalt: 'unit-test-salt' }, ...over },
});

async function boot(
  config: Record<string, unknown>,
  entities: any[] = [],
  extra: any[] = [],
) {
  const addEntityProvider = jest.fn();
  const addProcessor = jest.fn();
  const backend = await startTestBackend({
    extensionPoints: [
      [
        catalogProcessingExtensionPoint,
        { addEntityProvider, addProcessor } as any,
      ],
    ],
    features: [
      catalogModuleDecisionRecords,
      mockServices.rootConfig.factory({ data: config as any }),
      catalogServiceMock.factory({ entities }),
      ...extra,
    ],
  });
  return { addEntityProvider, addProcessor, backend };
}

describe('catalogModuleDecisionRecords', () => {
  it('T-CAT-MOD-1 registers the entity provider, the org provider and the processor', async () => {
    const { addEntityProvider, addProcessor, backend } = await boot(data());
    expect(
      addEntityProvider.mock.calls.map(c => c[0].getProviderName()).sort(),
    ).toEqual([
      'DecisionRecordEntityProvider',
      'DecisionRecordsOrgEntityProvider',
      'RepositoryInsightsProvider',
    ]);
    expect(addProcessor).toHaveBeenCalledTimes(1);
    expect(addProcessor.mock.calls[0][0].getProcessorName()).toBe(
      'DecisionRecordProcessor',
    );
    await backend.stop();
  });

  it('T-CAT-MOD-1 registers custom lifecycles and templates from config', async () => {
    const { addProcessor, backend } = await boot(
      data({
        lifecycles: [
          {
            id: 'acme-arb',
            kind: 'ADR',
            title: 'ARB',
            initial: 'proposed',
            statuses: [{ id: 'proposed', label: 'Proposed', category: 'open' }],
          },
        ],
        templates: [
          {
            id: 'acme-tpl',
            kind: 'ADR',
            title: 'T',
            description: 'd',
            source: 'custom',
            statusFrom: 'frontmatter',
            sections: [{ heading: 'Why', required: true }],
            skeleton: '# {{title}}\n\n## Why\n',
          },
        ],
      }),
    );
    const processor = addProcessor.mock.calls[0][0];
    const entity = {
      apiVersion: 'decisions.backstage.io/v1alpha1',
      kind: 'ADR',
      metadata: { name: 'x', namespace: 'default' },
      spec: {
        status: 'proposed',
        statusCategory: 'open',
        lifecycle: 'acme-arb',
        template: 't',
        completeness: 1,
        diagrams: [],
        scope: 'default',
        location: 'service',
      },
    };
    expect(await processor.preProcessEntity(entity)).toBe(entity);
    await backend.stop();
  });

  it('T-REP-7 registers no insights provider when techInsights.repositoryInsights.enabled is false', async () => {
    const { addEntityProvider, backend } = await boot({
      ...data(),
      techInsights: { repositoryInsights: { enabled: false } },
    });
    expect(
      addEntityProvider.mock.calls.map(c => c[0].getProviderName()).sort(),
    ).toEqual([
      'DecisionRecordEntityProvider',
      'DecisionRecordsOrgEntityProvider',
    ]);
    await backend.stop();
  });

  it('T-CAT-MOD-1 enables the local provider outside production and exposes the SCM extension point', async () => {
    const { addEntityProvider, backend } = await boot(
      data({
        dev: {
          localRepos: {
            enabled: true,
            root: '/nonexistent',
            outDir: '/nonexistent-out',
          },
        },
        discovery: {
          targets: [{ kind: 'github-org', host: 'github.com', org: 'none' }],
        },
      }),
    );
    expect(addEntityProvider).toHaveBeenCalledTimes(3);
    expect(decisionScmExtensionPoint.id).toBe('decision-records.scm');
    await backend.stop();
  });

  it('T-CAT-MOD-2 other modules can add SCM providers through the extension point', async () => {
    const added: string[] = [];
    const contributor = createBackendModule({
      pluginId: 'catalog',
      moduleId: 'test-scm',
      register(env) {
        env.registerInit({
          deps: { scm: decisionScmExtensionPoint },
          async init({ scm }) {
            scm.addScmProvider({ type: 'gitlab', supports: () => true } as any);
            added.push('gitlab');
          },
        });
      },
    });
    const { backend } = await boot(data(), [], [contributor]);
    expect(added).toEqual(['gitlab']);
    await backend.stop();
  });

  it('T-CAT-MOD-1 refuses to start with an invalid configuration', async () => {
    await expect(
      boot({ integrations: {}, decisionRecords: {} }),
    ).rejects.toThrow(/identitySalt/);
  });
});
