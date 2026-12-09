import type {
  EntityProviderConnection,
  EntityProviderMutation,
} from '@backstage/plugin-catalog-node';
import {
  RepoRef,
  RepositorySnapshot,
  ScmProvider,
} from '@gpachnanda/plugin-decision-records-node';
import {
  ComponentRef,
  InsightsSettings,
  RepositoryInsightsProvider,
} from './RepositoryInsightsProvider';

const settings: InsightsSettings = {
  windowDays: 90,
  staleBranchDays: 30,
  hotspotCount: 10,
  maxRepositories: 200,
  refreshHours: 24,
  concurrency: 2,
};

const repo = (name: string, host = 'github.com'): RepoRef => ({
  scm: 'github',
  host,
  owner: 'acme',
  name,
});
const comp = (name: string, host?: string, owner?: string): ComponentRef => ({
  name,
  namespace: 'default',
  ...(owner === undefined ? {} : { owner }),
  repo: repo(name, host),
});

const snapshot = (
  over: Partial<RepositorySnapshot> = {},
): RepositorySnapshot => ({
  headSha: 'h1',
  defaultBranch: 'main',
  pulls: [{ number: 1, state: 'open', openedAt: '2026-11-25T00:00:00Z' }],
  workflowRuns: [],
  checkRuns: [],
  branches: [],
  commits: [{ author: 'hash-a', at: '2026-11-30T00:00:00Z', files: ['a.ts'] }],
  releases: [],
  fileSizes: { 'a.ts': 50 },
  ...over,
});

type Fake = ScmProvider & {
  getInsightsFingerprint: jest.Mock;
  getRepositorySnapshot: jest.Mock;
};
const fake = (): Fake =>
  ({
    type: 'github',
    supports: (h: string) => h === 'github.com',
    getInsightsFingerprint: jest.fn(async () => 'fp1'),
    getRepositorySnapshot: jest.fn(async () => snapshot()),
  } as unknown as Fake);

function setup(opts: {
  components?: ComponentRef[];
  provider?: ScmProvider;
  settings?: Partial<InsightsSettings>;
  quality?: (c: ComponentRef) => Promise<object>;
  clock?: { now: Date };
}) {
  const clock = opts.clock ?? { now: new Date('2026-12-01T00:00:00Z') };
  const logger = { warn: jest.fn(), info: jest.fn() };
  const provider = opts.provider ?? fake();
  const components = { current: opts.components ?? [comp('svc')] };
  const entityProvider = new RepositoryInsightsProvider({
    taskRunner: { run: async t => t.fn() },
    logger,
    settings: { ...settings, ...opts.settings },
    listComponents: async () => {
      if (!components.current) throw new Error('catalog down');
      return components.current;
    },
    providerFor: host => (provider.supports(host) ? provider : undefined),
    now: () => clock.now,
    quality: opts.quality as never,
  });
  const mutations: EntityProviderMutation[] = [];
  const connection = {
    applyMutation: async (m: EntityProviderMutation) => {
      mutations.push(m);
    },
    refresh: async () => undefined,
  } as EntityProviderConnection;
  const emitted = () => {
    const last = mutations[mutations.length - 1] as {
      entities: Array<{ entity: any; locationKey?: string }>;
    };
    return last.entities;
  };
  return {
    entityProvider,
    connection,
    mutations,
    emitted,
    logger,
    provider,
    components,
    clock,
  };
}

describe('RepositoryInsightsProvider', () => {
  it('T-REP-10 names itself and does nothing before it is connected', async () => {
    const s = setup({});
    expect(s.entityProvider.getProviderName()).toBe(
      'RepositoryInsightsProvider',
    );
    await s.entityProvider.refresh();
    expect(s.mutations).toEqual([]);
  });

  it('T-REP-10 writes one repository-insights Resource per Component, with the facts and no login', async () => {
    const s = setup({
      components: [comp('svc', undefined, 'group:default/team-a')],
    });
    await s.entityProvider.connect(s.connection);
    expect(s.mutations[0].type).toBe('full');
    const [e] = s.emitted();
    expect(e.locationKey).toBe('decision-records:repository-insights');
    expect(e.entity).toMatchObject({
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'Resource',
      metadata: {
        name: 'svc',
        namespace: 'default',
        title: 'Repository insights: svc',
        annotations: {
          'decisions.backstage.io/component': 'component:default/svc',
          // the catalog refuses a provider's entity without both location annotations
          'backstage.io/managed-by-location':
            'decision-records:repository-insights/svc',
          'backstage.io/managed-by-origin-location':
            'decision-records:repository-insights/svc',
        },
      },
      spec: {
        type: 'repository-insights',
        owner: 'group:default/team-a',
        insights: {
          collectedAt: '2026-12-01T00:00:00.000Z',
          headSha: 'h1',
          windowDays: 90,
          pullRequests: { openPullRequests: 1 },
          ownership: { activeAuthors: 1, hasCatalogOwner: true },
          hotspots: [{ path: 'a.ts', changes: 1, bytes: 50 }],
        },
      },
    });
    expect(JSON.stringify(e.entity)).not.toMatch(/login/i);
  });

  it('T-REP-10 uses "unknown" as the owner of a Component without one, and says so in the facts', async () => {
    const s = setup({ components: [comp('svc')] });
    await s.entityProvider.connect(s.connection);
    const [e] = s.emitted();
    expect(e.entity.spec.owner).toBe('unknown');
    expect(e.entity.spec.insights.ownership.hasCatalogOwner).toBe(false);
  });

  it('T-REP-1 skips a Component on a host without a provider, and a provider without the two reads', async () => {
    const noReads = {
      type: 'github',
      supports: () => true,
    } as unknown as ScmProvider;
    const a = setup({ components: [comp('svc', 'gitlab.example.com')] });
    await a.entityProvider.connect(a.connection);
    expect(a.emitted()).toEqual([]);
    const b = setup({ components: [comp('svc')], provider: noReads });
    await b.entityProvider.connect(b.connection);
    expect(b.emitted()).toEqual([]);
  });

  it('T-REP-6 does not read an unchanged repository again until the refresh time has passed', async () => {
    const s = setup({});
    await s.entityProvider.connect(s.connection);
    await s.entityProvider.refresh();
    expect(s.provider.getRepositorySnapshot as jest.Mock).toHaveBeenCalledTimes(
      1,
    );
    expect(s.emitted()).toHaveLength(1);
    s.clock.now = new Date('2026-12-02T00:00:01Z');
    await s.entityProvider.refresh();
    expect(s.provider.getRepositorySnapshot as jest.Mock).toHaveBeenCalledTimes(
      2,
    );
  });

  it('T-REP-6 reads a repository again as soon as its fingerprint changes', async () => {
    const s = setup({});
    await s.entityProvider.connect(s.connection);
    (s.provider.getInsightsFingerprint as jest.Mock).mockResolvedValue('fp2');
    await s.entityProvider.refresh();
    expect(s.provider.getRepositorySnapshot as jest.Mock).toHaveBeenCalledTimes(
      2,
    );
  });

  it('T-REP-6 reads at most maxRepositories repositories in one run', async () => {
    const s = setup({
      components: [comp('a'), comp('b'), comp('c')],
      settings: { maxRepositories: 2 },
    });
    await s.entityProvider.connect(s.connection);
    expect(s.emitted().map(e => e.entity.metadata.name)).toEqual(['a', 'b']);
  });

  it('T-REP-6 skips a repository that fails, keeps its previous facts, and warns without the error body', async () => {
    const s = setup({ components: [comp('a'), comp('b')] });
    await s.entityProvider.connect(s.connection);
    (s.provider.getInsightsFingerprint as jest.Mock).mockImplementation(
      async (r: RepoRef) => {
        if (r.name === 'a') throw new Error('rate limited');
        return 'fp-new';
      },
    );
    await s.entityProvider.refresh();
    expect(s.emitted().map(e => e.entity.metadata.name)).toEqual(['a', 'b']);
    expect(s.logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('github.com/acme/a'),
    );
  });

  it('T-REP-6 says how many repositories it wrote out of how many Components it found', async () => {
    const provider = fake();
    provider.getRepositorySnapshot.mockRejectedValueOnce(new Error('boom'));
    const s = setup({ provider, components: [comp('a'), comp('b')] });
    await s.entityProvider.connect(s.connection);
    expect(s.logger.info).toHaveBeenCalledWith(
      'Repository insights: wrote 1 of 2 repositories',
    );
  });

  it('T-REP-6 emits nothing for a repository that fails the first time', async () => {
    const provider = fake();
    provider.getRepositorySnapshot.mockRejectedValue(new Error('boom'));
    const s = setup({ provider });
    await s.entityProvider.connect(s.connection);
    expect(s.emitted()).toEqual([]);
    expect(s.logger.warn).toHaveBeenCalledTimes(1);
  });

  it('T-REP-8 adds coverage and the gate when the quality reader is configured, and nothing when it finds none', async () => {
    const withQ = setup({
      quality: async () => ({ coveragePercent: 80, qualityGatePassing: true }),
    });
    await withQ.entityProvider.connect(withQ.connection);
    expect(withQ.emitted()[0].entity.spec.insights.quality).toEqual({
      coveragePercent: 80,
      qualityGatePassing: true,
    });
    const none = setup({ quality: async () => ({}) });
    await none.entityProvider.connect(none.connection);
    expect(none.emitted()[0].entity.spec.insights).not.toHaveProperty(
      'quality',
    );
    const off = setup({});
    await off.entityProvider.connect(off.connection);
    expect(off.emitted()[0].entity.spec.insights).not.toHaveProperty('quality');
  });

  it('T-REP-8 keeps the other facts and warns when the quality reader fails', async () => {
    const s = setup({
      quality: async () => {
        throw new Error('sonarqube answered 401');
      },
    });
    await s.entityProvider.connect(s.connection);
    const insights = s.emitted()[0].entity.spec.insights;
    expect(insights.pullRequests.openPullRequests).toBe(1);
    expect(insights).not.toHaveProperty('quality');
    expect(s.logger.warn).toHaveBeenCalledWith(
      'Quality of github.com/acme/svc could not be read: sonarqube answered 401',
    );
  });

  it('T-REP-10 removes the entity of a Component that is gone', async () => {
    const s = setup({ components: [comp('a'), comp('b')] });
    await s.entityProvider.connect(s.connection);
    s.components.current = [comp('b')];
    await s.entityProvider.refresh();
    expect(s.emitted().map(e => e.entity.metadata.name)).toEqual(['b']);
  });

  it('T-REP-1 warns and keeps the last facts when the Components cannot be listed', async () => {
    const s = setup({});
    await s.entityProvider.connect(s.connection);
    const before = s.mutations.length;
    s.components.current = undefined as unknown as ComponentRef[];
    await s.entityProvider.refresh();
    expect(s.mutations).toHaveLength(before);
    expect(s.logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('Components'),
    );
  });
});
