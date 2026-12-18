import { ConfigReader } from '@backstage/config';
import { ScmIntegrations } from '@backstage/integration';
import { mkdirSync, mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { LocalScmProvider } from '../local';
import { discoverRepos } from './discoverRepos';

const integrations = ScmIntegrations.fromConfig(
  new ConfigReader({ integrations: { github: [{ host: 'github.com' }] } }),
);
const cfg = (over: Record<string, unknown> = {}) =>
  ({ repos: [], exclude: [], targets: [], ...over } as any);

describe('discoverRepos', () => {
  let root: string;
  let provider: LocalScmProvider;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'dr-disc-'));
    mkdirSync(join(root, 'acme', 'architecture'), { recursive: true });
    mkdirSync(join(root, 'acme', 'payments-api'), { recursive: true });
    mkdirSync(join(root, 'acme', 'archive-old'), { recursive: true });
    provider = new LocalScmProvider({ root, outDir: root, salt: 's' });
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));
  const runFull = (c: any, catalog: any = async () => [], extra: any = {}) =>
    discoverRepos({
      config: c,
      integrations,
      providers: [provider],
      catalogSources: catalog,
      logger: { debug: jest.fn(), warn: jest.fn() },
      ...extra,
    });
  const run = async (c: any, catalog: any = async () => [], extra: any = {}) =>
    (await runFull(c, catalog, extra)).repos;
  const keys = (r: Awaited<ReturnType<typeof run>>) =>
    r.map(x => `${x.repo.owner}/${x.repo.name}`).sort();

  it('T-CAT-DISC-1 explicit repositories (string and object form) are parsed, with inline config', async () => {
    const r = await run(
      cfg({
        repos: [
          { url: 'https://github.com/adr/madr' },
          {
            url: 'https://github.com/backstage/backstage/tree/master/docs',
            ref: 'master',
            config: {
              version: 1,
              records: [
                {
                  id: 'x',
                  kind: 'ADR',
                  path: 'docs/architecture-decisions',
                  numbering: 'sequential',
                  numberingScope: 'scope',
                },
              ],
            },
          },
        ],
      }),
    );
    expect(keys(r)).toEqual(['adr/madr', 'backstage/backstage']);
    const bs = r.find(x => x.repo.name === 'backstage')!;
    expect(bs.repo.defaultBranch).toBe('master');
    expect(bs.inlineConfig?.records?.[0].id).toBe('x');
    expect(r.find(x => x.repo.name === 'madr')!.inlineConfig).toBeUndefined();
  });

  it('T-CAT-DISC-7 a run without failures is complete', async () => {
    expect((await runFull(cfg())).complete).toBe(true);
  });

  it('T-CAT-DISC-1 organisation targets list repositories through the provider', async () => {
    const r = await run(
      cfg({
        targets: [{ kind: 'github-org', host: 'github.com', org: 'acme' }],
      }),
    );
    expect(keys(r)).toEqual([
      'acme/architecture',
      'acme/archive-old',
      'acme/payments-api',
    ]);
  });

  it('T-CAT-DISC-1 a target whose host has no provider is skipped with a warning', async () => {
    const logger = { debug: jest.fn(), warn: jest.fn() };
    const r = await run(
      cfg({
        targets: [
          {
            kind: 'gitlab-group',
            host: 'gitlab.nowhere.io',
            group: 'x',
            includeSubgroups: true,
          },
        ],
      }),
      async () => [],
      { logger },
    );
    expect(r).toEqual([]);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('gitlab.nowhere.io'),
    );
  });

  it('T-CAT-DISC-1 a failing target does not stop discovery, and T-CAT-DISC-7 marks the result incomplete', async () => {
    const logger = { debug: jest.fn(), warn: jest.fn() };
    const broken = {
      supports: () => true,
      async *listRepositories() {
        throw new Error('api down');
      },
    } as any;
    const r = await runFull(
      cfg({
        repos: [{ url: 'https://github.com/adr/madr' }],
        targets: [{ kind: 'github-org', host: 'github.com', org: 'acme' }],
      }),
      async () => [],
      { providers: [broken], logger },
    );
    expect(keys(r.repos)).toEqual(['adr/madr']);
    // T-CAT-DISC-7: the repositories of that target are missing, not gone
    expect(r.complete).toBe(false);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('api down'),
    );
  });

  it('T-CAT-DISC-2 repositories registered in the catalog are found through their source-location', async () => {
    const r = await run(cfg(), async () => [
      { sourceLocation: 'url:https://github.com/acme/payments-api/tree/main/' },
      {
        sourceLocation:
          'https://github.com/acme/architecture/blob/main/catalog-info.yaml',
      },
      { sourceLocation: 'url:https://example.org/other/repo' },
      {},
    ]);
    expect(keys(r)).toEqual(['acme/architecture', 'acme/payments-api']);
  });

  it('T-CAT-DISC-4 the legacy backstage.io/adr-location becomes an ADR scope', async () => {
    const r = await run(cfg(), async () => [
      {
        sourceLocation:
          'url:https://github.com/acme/payments-api/tree/main/services/pay/',
        adrLocation: 'docs/decisions',
      },
      {
        sourceLocation: 'url:https://github.com/acme/architecture/tree/main/',
        adrLocation: 'https://github.com/acme/architecture/tree/main/adrs',
      },
    ]);
    const pay = r.find(x => x.repo.name === 'payments-api')!;
    expect(pay.inlineConfig?.records).toEqual([
      expect.objectContaining({
        kind: 'ADR',
        path: 'services/pay/docs/decisions',
      }),
    ]);
    const arch = r.find(x => x.repo.name === 'architecture')!;
    expect(arch.inlineConfig?.records).toEqual([
      expect.objectContaining({ kind: 'ADR', path: 'adrs' }),
    ]);
  });

  it('T-CAT-DISC-8 the records of a legacy adr-location are decisions for the component that names it', async () => {
    const r = await run(cfg(), async () => [
      {
        entityRef: 'component:default/pay',
        sourceLocation:
          'url:https://github.com/acme/payments-api/tree/main/services/pay/',
        adrLocation: 'docs/decisions',
      },
      {
        sourceLocation: 'url:https://github.com/acme/architecture/tree/main/',
        adrLocation: 'adrs',
      },
    ]);
    expect(
      r.find(x => x.repo.name === 'payments-api')!.inlineConfig?.records?.[0]
        .decisionFor,
    ).toEqual(['component:default/pay']);
    // without an entity there is nothing to link to
    expect(
      r.find(x => x.repo.name === 'architecture')!.inlineConfig?.records?.[0]
        .decisionFor,
    ).toBeUndefined();
  });

  it("T-CAT-DISC-4 a legacy adr-location relative to a catalog-info.yaml file is resolved from that file's directory", async () => {
    const r = await run(cfg(), async () => [
      {
        sourceLocation:
          'url:https://github.com/acme/payments-api/blob/main/services/pay/catalog-info.yaml',
        adrLocation: 'docs/decisions',
      },
    ]);
    expect(r[0].inlineConfig?.records).toEqual([
      expect.objectContaining({ path: 'services/pay/docs/decisions' }),
    ]);
  });

  it('T-CAT-DISC-4 a legacy adr-location that cannot be resolved still discovers the repo, without a scope', async () => {
    const r = await run(cfg(), async () => [
      {
        sourceLocation: 'url:https://github.com/acme/payments-api',
        adrLocation: '../../../../outside',
      },
    ]);
    expect(r).toHaveLength(1);
    expect(r[0].inlineConfig).toBeUndefined();
  });

  it('T-CAT-DISC-1 the same repository from several sources appears once, and explicit config wins over catalog-derived scopes', async () => {
    const r = await run(
      cfg({
        repos: [
          {
            url: 'https://github.com/acme/payments-api',
            config: {
              version: 1,
              records: [
                {
                  id: 'mine',
                  kind: 'ADR',
                  path: 'adr',
                  numbering: 'sequential',
                  numberingScope: 'scope',
                },
              ],
            },
          },
        ],
        targets: [{ kind: 'github-org', host: 'github.com', org: 'acme' }],
      }),
      async () => [
        {
          sourceLocation: 'url:https://github.com/acme/payments-api/tree/main/',
          adrLocation: 'docs/adr',
        },
      ],
    );
    expect(r.filter(x => x.repo.name === 'payments-api')).toHaveLength(1);
    expect(
      r.find(x => x.repo.name === 'payments-api')!.inlineConfig?.records?.[0]
        .id,
    ).toBe('mine');
  });

  it('T-CAT-DISC-5 excluded repositories are removed, and unsupported URLs are skipped', async () => {
    const logger = { debug: jest.fn(), warn: jest.fn() };
    const r = await run(
      cfg({
        repos: [
          { url: 'https://github.com/acme/archive-2020' },
          { url: 'https://elsewhere.example/a/b' },
          { url: 'https://github.com/acme/keep' },
        ],
        exclude: ['github.com/acme/archive-*'],
      }),
      async () => [],
      { logger },
    );
    expect(keys(r)).toEqual(['acme/keep']);
    expect(logger.debug).toHaveBeenCalledWith(
      expect.stringContaining('elsewhere.example'),
    );
  });
});
