import { EntityProviderConnection } from '@backstage/plugin-catalog-node';
import { DecisionRecordEntity } from '@gpachnanda/plugin-decision-records-common';
import { RepoRef } from '@gpachnanda/plugin-decision-records-node';
import { ScanOutcome, ScannedRecord } from '../scan/scanRepo';
import {
  DecisionRecordEntityProvider,
  DiscoveredRepo,
} from './DecisionRecordEntityProvider';

const R = (owner: string, name: string): RepoRef => ({
  scm: 'github',
  host: 'github.com',
  owner,
  name,
  defaultBranch: 'main',
});
const disc = (owner: string, name: string): DiscoveredRepo => ({
  repo: R(owner, name),
});
const entity = (
  name: string,
  over: Record<string, unknown> = {},
  annotations: Record<string, string> = {},
): DecisionRecordEntity =>
  ({
    apiVersion: 'decisions.backstage.io/v1alpha1',
    kind: 'ADR',
    metadata: {
      name,
      namespace: 'default',
      annotations: {
        'decisions.backstage.io/source-location': `url:https://github.com/x/${name}.md`,
        ...annotations,
      },
    },
    spec: {
      status: 'accepted',
      statusCategory: 'accepted',
      lifecycle: 'adr-default',
      template: 't',
      completeness: 1,
      diagrams: [],
      scope: 'default',
      location: 'service',
      ...over,
    },
  } as DecisionRecordEntity);
const rec = (
  name: string,
  extra: Partial<ScannedRecord> = {},
  over: Record<string, unknown> = {},
  ann: Record<string, string> = {},
): ScannedRecord => ({
  entity: entity(name, over, ann),
  filePath: `docs/adr/${name}.md`,
  ...extra,
});
const ok = (records: ScannedRecord[], headSha = 'sha1'): ScanOutcome => ({
  skipped: false,
  headSha,
  records,
  repoWarnings: [],
  fileErrors: 0,
  stubsSkipped: 0,
});

const conn = () =>
  ({
    applyMutation: jest.fn(async () => {}),
    refresh: jest.fn(),
  } as unknown as EntityProviderConnection & { applyMutation: jest.Mock });
const logger = () => ({ warn: jest.fn(), info: jest.fn(), debug: jest.fn() });
const names = (m: any) =>
  (m.entities ?? m.added).map((e: any) => e.entity.metadata.name).sort();

interface Fx {
  repos: DiscoveredRepo[];
  /** false: the listing was cut short (default true) */
  complete?: boolean;
  results: Record<string, ScanOutcome | Error>;
}
const setup = (fx: Fx, extra: Record<string, unknown> = {}) => {
  const log = logger();
  const taskRunner = {
    run: jest.fn(async (_task: { id: string; fn: () => Promise<void> }) => {}),
  };
  const scan = jest.fn(
    async (d: DiscoveredRepo, _slug: string, _opts: unknown) => {
      const r = fx.results[`${d.repo.owner}/${d.repo.name}`];
      if (r instanceof Error) throw r;
      return r;
    },
  );
  const provider = new DecisionRecordEntityProvider({
    taskRunner,
    logger: log,
    discover: async () => ({ repos: fx.repos, complete: fx.complete ?? true }),
    scan,
    ...extra,
  } as any);
  return { provider, log, taskRunner, scan };
};

describe('DecisionRecordEntityProvider', () => {
  it('T-CAT-SCHED-1 registers the scheduled full scan with the documented id on connect', async () => {
    const { provider, taskRunner } = setup({ repos: [], results: {} });
    await provider.connect(conn());
    expect(provider.getProviderName()).toBe('DecisionRecordEntityProvider');
    expect(taskRunner.run).toHaveBeenCalledWith({
      id: 'decision-records-full-scan',
      fn: expect.any(Function),
    });
  });

  it('T-CAT-SCHED-1 the scheduled task runs a refresh', async () => {
    const fx: Fx = {
      repos: [disc('acme', 'a')],
      results: { 'acme/a': ok([rec('a-adr-0001')]) },
    };
    const { provider, taskRunner } = setup(fx);
    taskRunner.run.mockImplementation(async ({ fn }) => fn());
    const c = conn();
    await provider.connect(c);
    expect(c.applyMutation).toHaveBeenCalledTimes(1);
  });

  it('T-CAT-ENT-4 the first refresh is a full mutation with the repo location key; refresh before connect does nothing', async () => {
    const fx: Fx = {
      repos: [disc('acme', 'a')],
      results: { 'acme/a': ok([rec('a-adr-0001'), rec('a-adr-0002')]) },
    };
    const { provider, scan } = setup(fx);
    await provider.refresh();
    expect(scan).not.toHaveBeenCalled();
    const c = conn();
    await provider.connect(c);
    await provider.refresh();
    const m = c.applyMutation.mock.calls[0][0];
    expect(m.type).toBe('full');
    expect(names(m)).toEqual(['a-adr-0001', 'a-adr-0002']);
    expect(m.entities[0].locationKey).toBe(
      'decision-records:repo:github.com/acme/a',
    );
  });

  it('T-CAT-SCAN-1 skipped repos keep their entities and an unchanged scan applies no mutation; the previous sha is passed on', async () => {
    const fx: Fx = {
      repos: [disc('acme', 'a')],
      results: { 'acme/a': ok([rec('a-adr-0001')], 'sha-1') },
    };
    const { provider, scan } = setup(fx);
    const c = conn();
    await provider.connect(c);
    await provider.refresh();
    fx.results['acme/a'] = { skipped: true, headSha: 'sha-1' };
    await provider.refresh();
    expect(scan).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.any(String),
      { previousHeadSha: 'sha-1', force: false },
    );
    fx.results['acme/a'] = ok([rec('a-adr-0001')], 'sha-1');
    await provider.refresh();
    expect(c.applyMutation).toHaveBeenCalledTimes(1);
    await provider.refresh({ force: true });
    expect(scan).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.any(String),
      { previousHeadSha: 'sha-1', force: true },
    );
  });

  it('T-CAT-ENT-3 later refreshes are deltas: changed and new entities are added, vanished ones removed', async () => {
    const fx: Fx = {
      repos: [disc('acme', 'a')],
      results: { 'acme/a': ok([rec('a-adr-0001'), rec('a-adr-0002')]) },
    };
    const { provider } = setup(fx);
    const c = conn();
    await provider.connect(c);
    await provider.refresh();
    fx.results['acme/a'] = ok(
      [rec('a-adr-0001', {}, { status: 'rejected' }), rec('a-adr-0003')],
      'sha2',
    );
    await provider.refresh();
    const m = c.applyMutation.mock.calls[1][0];
    expect(m.type).toBe('delta');
    expect(names(m)).toEqual(['a-adr-0001', 'a-adr-0003']);
    expect(m.removed.map((e: any) => e.entity.metadata.name)).toEqual([
      'a-adr-0002',
    ]);
  });

  it('T-CAT-ENT-3 a repository that is no longer discovered loses its entities', async () => {
    const fx: Fx = {
      repos: [disc('acme', 'a'), disc('acme', 'b')],
      results: { 'acme/a': ok([rec('a-1')]), 'acme/b': ok([rec('b-1')]) },
    };
    const { provider } = setup(fx);
    const c = conn();
    await provider.connect(c);
    await provider.refresh();
    fx.repos = [disc('acme', 'a')];
    await provider.refresh();
    const m = c.applyMutation.mock.calls[1][0];
    expect(m.added).toEqual([]);
    expect(m.removed.map((e: any) => e.entity.metadata.name)).toEqual(['b-1']);
  });

  it('T-CAT-DISC-7 an incomplete listing keeps the repositories it did not list, and a complete one removes them', async () => {
    const fx: Fx = {
      repos: [disc('acme', 'a'), disc('acme', 'b')],
      results: { 'acme/a': ok([rec('a-1')]), 'acme/b': ok([rec('b-1')]) },
    };
    const { provider } = setup(fx);
    const c = conn();
    await provider.connect(c);
    await provider.refresh();
    // the listing of one organisation failed: b is simply missing from it
    fx.repos = [disc('acme', 'a')];
    fx.complete = false;
    await provider.refresh();
    const kept = c.applyMutation.mock.calls[1]?.[0];
    expect(kept?.removed ?? []).toEqual([]);
    // the next listing is complete and b is really gone
    fx.complete = true;
    await provider.refresh();
    const m = c.applyMutation.mock.calls.at(-1)![0];
    expect(m.removed.map((e: any) => e.entity.metadata.name)).toEqual(['b-1']);
  });

  it('T-CAT-DISC-7 a repository kept through an incomplete listing is not scanned again from scratch when it returns', async () => {
    const fx: Fx = {
      repos: [disc('acme', 'a'), disc('acme', 'b')],
      results: { 'acme/a': ok([rec('a-1')]), 'acme/b': ok([rec('b-1')]) },
    };
    const { provider, scan } = setup(fx);
    await provider.connect(conn());
    await provider.refresh();
    fx.repos = [disc('acme', 'a')];
    fx.complete = false;
    await provider.refresh();
    fx.repos = [disc('acme', 'a'), disc('acme', 'b')];
    fx.complete = true;
    await provider.refresh();
    const lastB = scan.mock.calls.filter(([d]) => d.repo.name === 'b').at(-1)!;
    expect(lastB[2]).toMatchObject({ previousHeadSha: 'sha1' });
  });

  it('T-CAT-SCAN-6 a failing repo is logged and keeps its previous entities', async () => {
    const fx: Fx = {
      repos: [disc('acme', 'a'), disc('acme', 'b')],
      results: { 'acme/a': ok([rec('a-1')]), 'acme/b': ok([rec('b-1')]) },
    };
    const { provider, log } = setup(fx);
    const c = conn();
    await provider.connect(c);
    await provider.refresh();
    fx.results['acme/b'] = new Error('rate limited');
    fx.results['acme/a'] = ok([rec('a-1'), rec('a-2')], 'sha2');
    await provider.refresh();
    const m = c.applyMutation.mock.calls[1][0];
    expect(names(m)).toEqual(['a-2']);
    expect(m.removed).toEqual([]);
    expect(log.warn).toHaveBeenCalledWith(
      expect.stringContaining('rate limited'),
    );
  });

  it('T-CAT-DISC-1 a discovery failure is logged and changes nothing', async () => {
    const log = logger();
    const provider = new DecisionRecordEntityProvider({
      taskRunner: { run: jest.fn() },
      logger: log,
      discover: async () => {
        throw new Error('catalog unavailable');
      },
      scan: jest.fn(),
    } as any);
    const c = conn();
    await provider.connect(c);
    await provider.refresh();
    expect(c.applyMutation).not.toHaveBeenCalled();
    expect(log.warn).toHaveBeenCalledWith(
      expect.stringContaining('catalog unavailable'),
    );
  });

  it('T-CAT-DISC-1 beforeRefresh runs once per refresh, and its failure does not stop the refresh', async () => {
    const fx: Fx = {
      repos: [disc('acme', 'a')],
      results: { 'acme/a': ok([rec('a-1')]) },
    };
    const before = jest
      .fn()
      .mockRejectedValueOnce(new Error('org fetch failed'))
      .mockResolvedValue(undefined);
    const { provider, log } = setup(fx, { beforeRefresh: before });
    const c = conn();
    await provider.connect(c);
    await provider.refresh();
    await provider.refresh();
    expect(before).toHaveBeenCalledTimes(2);
    expect(c.applyMutation).toHaveBeenCalledTimes(1);
    expect(log.warn).toHaveBeenCalledWith(
      expect.stringContaining('org fetch failed'),
    );
  });

  it('T-CAT-SCAN-2 limits concurrent scans', async () => {
    const repos = Array.from({ length: 6 }, (_, i) => disc('acme', `r${i}`));
    let inFlight = 0;
    let max = 0;
    const scan = jest.fn(async (d: DiscoveredRepo) => {
      inFlight++;
      max = Math.max(max, inFlight);
      await new Promise(r => setTimeout(r, 10));
      inFlight--;
      return ok([rec(`${d.repo.name}-1`)]);
    });
    const provider = new DecisionRecordEntityProvider({
      taskRunner: { run: jest.fn() },
      logger: logger(),
      discover: async () => ({ repos, complete: true }),
      scan,
      concurrency: 2,
    } as any);
    await provider.connect(conn());
    await provider.refresh();
    expect(max).toBe(2);
    expect(scan).toHaveBeenCalledTimes(6);
  });

  it('T-CAT-SCAN-2 defaults to a concurrency of 8', async () => {
    const repos = Array.from({ length: 12 }, (_, i) => disc('acme', `r${i}`));
    let inFlight = 0;
    let max = 0;
    const scan = async (d: DiscoveredRepo) => {
      inFlight++;
      max = Math.max(max, inFlight);
      await new Promise(r => setTimeout(r, 5));
      inFlight--;
      return ok([rec(`${d.repo.name}-1`)]);
    };
    const provider = new DecisionRecordEntityProvider({
      taskRunner: { run: jest.fn() },
      logger: logger(),
      discover: async () => ({ repos, complete: true }),
      scan,
    } as any);
    await provider.connect(conn());
    await provider.refresh();
    expect(max).toBe(8);
  });

  it('T-CAT-DISC-1 repositories with the same name get owner-qualified slugs; unique names keep the plain slug', async () => {
    const fx: Fx = {
      repos: [disc('acme', 'api'), disc('beta', 'api'), disc('acme', 'web')],
      results: { 'acme/api': ok([]), 'beta/api': ok([]), 'acme/web': ok([]) },
    };
    const { provider, scan } = setup(fx);
    await provider.connect(conn());
    await provider.refresh();
    const slugs = Object.fromEntries(
      scan.mock.calls.map(([d, slug]) => [
        `${d.repo.owner}/${d.repo.name}`,
        slug,
      ]),
    );
    expect(slugs).toEqual({
      'acme/api': 'acme-api',
      'beta/api': 'beta-api',
      'acme/web': 'web',
    });
  });

  describe('mirrors (ADR013)', () => {
    const mirrorFx = (
      centralOver: Partial<ScannedRecord> = {},
      serviceOver: Partial<ScannedRecord> = {},
      centralHash = 'h',
      serviceHash = 'h',
    ): Fx => ({
      repos: [disc('acme', 'architecture'), disc('acme', 'payments-api')],
      results: {
        'acme/architecture': ok([
          rec(
            'arch-adr-1',
            { frontmatterId: 'pay/adr-1', ...centralOver },
            { location: 'central' },
            {
              'decisions.backstage.io/content-hash': centralHash,
              'decisions.backstage.io/source-location':
                'url:https://github.com/acme/architecture/blob/main/x.md',
            },
          ),
        ]),
        'acme/payments-api': ok([
          rec(
            'svc-adr-1',
            { frontmatterId: 'pay/adr-1', ...serviceOver },
            { location: 'service' },
            {
              'decisions.backstage.io/content-hash': serviceHash,
              'decisions.backstage.io/source-location':
                'url:https://github.com/acme/payments-api/blob/main/x.md',
            },
          ),
        ]),
      },
    });
    const emitted = async (fx: Fx) => {
      const { provider } = setup(fx);
      const c = conn();
      await provider.connect(c);
      await provider.refresh();
      return c.applyMutation.mock.calls[0][0].entities.map(
        (e: any) => e.entity,
      ) as DecisionRecordEntity[];
    };

    it('T-CAT-MIR-1 records without a shared id are all emitted', async () => {
      const fx = mirrorFx(
        { frontmatterId: undefined },
        { frontmatterId: undefined },
      );
      expect((await emitted(fx)).map(e => e.metadata.name).sort()).toEqual([
        'arch-adr-1',
        'svc-adr-1',
      ]);
    });

    it('T-CAT-MIR-1 an id that appears once is emitted as is, even without a source annotation or namespace', async () => {
      const only = rec('solo-adr-1', { frontmatterId: 'only/one' });
      delete (only.entity.metadata.annotations as any)[
        'decisions.backstage.io/source-location'
      ];
      delete (only.entity.metadata as any).namespace;
      const out = await emitted({
        repos: [disc('acme', 'a')],
        results: { 'acme/a': ok([only]) },
      });
      expect(out).toHaveLength(1);
    });

    it('T-CAT-MIR-1 a shared id yields one entity: the service copy is canonical and lists the other source', async () => {
      const out = await emitted(mirrorFx());
      expect(out).toHaveLength(1);
      expect(out[0].metadata.name).toBe('svc-adr-1');
      expect(out[0].spec.mirrors).toEqual([
        'https://github.com/acme/architecture/blob/main/x.md',
      ]);
      expect(out[0].spec.warnings).toBeUndefined();
    });

    it('T-CAT-MIR-1 a copy that declares itself canonical beats the service-copy default', async () => {
      const out = await emitted(
        mirrorFx(
          { canonical: 'https://github.com/acme/architecture/blob/main/x.md' },
          {},
        ),
      );
      expect(out).toHaveLength(1);
      expect(out[0].metadata.name).toBe('arch-adr-1');
      expect(out[0].spec.warnings).toBeUndefined();
    });

    it('T-CAT-MIR-1 when several copies are claimed as canonical, the first by repository order wins', async () => {
      const out = await emitted(
        mirrorFx(
          { canonical: 'https://github.com/acme/payments-api/blob/main/x.md' },
          { canonical: 'https://github.com/acme/architecture/blob/main/x.md' },
        ),
      );
      expect(out[0].metadata.name).toBe('arch-adr-1');
    });

    it('T-CAT-MIR-1 when a copy names the other as canonical, the named one wins', async () => {
      const out = await emitted(
        mirrorFx(
          {},
          { canonical: 'https://github.com/acme/architecture/blob/main/x.md' },
        ),
      );
      expect(out[0].metadata.name).toBe('arch-adr-1');
      expect(out[0].spec.mirrors).toEqual([
        'https://github.com/acme/payments-api/blob/main/x.md',
      ]);
      expect(out[0].spec.warnings).toBeUndefined();
    });

    it('T-CAT-MIR-1 differing content without a canonical declaration adds MIRROR_CONFLICT', async () => {
      const out = await emitted(mirrorFx({}, {}, 'hash-a', 'hash-b'));
      expect(out[0].spec.warnings!.map(w => w.code)).toContain(
        'MIRROR_CONFLICT',
      );
    });

    it('T-CAT-MIR-1 with no service copy and no declaration the first repository wins', async () => {
      const fx = mirrorFx();
      (fx.results['acme/payments-api'] as any).records[0].entity.spec.location =
        'central';
      const out = await emitted(fx);
      expect(out[0].metadata.name).toBe('arch-adr-1');
    });

    it('T-CAT-MIR-1 copies that lack a source annotation can still be grouped', async () => {
      const fx = mirrorFx();
      for (const k of Object.keys(fx.results))
        delete (
          (fx.results[k] as any).records[0].entity.metadata.annotations as any
        )['decisions.backstage.io/source-location'];
      const out = await emitted(fx);
      expect(out).toHaveLength(1);
    });

    it('T-CAT-MIR-1 two copies of equal rank fall back to the repository order', async () => {
      const fx = mirrorFx();
      (fx.results['acme/architecture'] as any).records[0].entity.spec.location =
        'service';
      expect((await emitted(fx))[0].metadata.name).toBe('arch-adr-1');
    });
  });
});
