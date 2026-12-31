import { resolve } from 'path';
import { RepositoryInsightsProvider } from './insights';
import { listComponents } from './insights/listComponents';
import { createQualityReader } from './insights/qualityReader';
import type {
  AuthService,
  DiscoveryService,
  LoggerService,
  SchedulerServiceTaskRunner,
  SchedulerServiceTaskScheduleDefinition,
  UrlReaderService,
} from '@backstage/backend-plugin-api';
import type { CatalogService } from '@backstage/plugin-catalog-node';
import { CATALOG_FILTER_EXISTS } from '@backstage/catalog-client';
import type { Config } from '@backstage/config';
import { ScmIntegrations } from '@backstage/integration';
import {
  applyTemplateLifecycles,
  HostUsage,
  LifecycleRegistry,
  TemplateRegistry,
} from '@gpachnanda/plugin-decision-records-common';
import {
  OrgRule,
  OrgUnit,
  RepoRef,
  ScmProvider,
} from '@gpachnanda/plugin-decision-records-node';
import { readModuleConfig } from './config';
import { LocalRepoFiles, UrlReaderRepoFiles, routeRepoFiles } from './files';
import { LocalScmProvider } from './local';
import { GithubScmProvider } from './scm';
import {
  ConfigOrgDirectory,
  HttpOrgDirectory,
  MergedOrgDirectory,
  OrgEntityProvider,
} from './org';
import { DecisionRecordProcessor } from './processor';
import { createUsagePublisher } from './usage';
import { DecisionRecordEntityProvider, DiscoveredRepo } from './provider';
import {
  CatalogRepoSource,
  createParseCache,
  discoverRepos,
  scanRepo,
} from './scan';

const ANNOTATION_SOURCE = 'backstage.io/source-location';
const ANNOTATION_ADR = 'backstage.io/adr-location';
const OWNED_KINDS = [
  'Component',
  'System',
  'API',
  'Resource',
  'Location',
  'Domain',
];

/** Plain dependencies of the catalog wiring, so it can be tested without a running backend. @public */
export interface WiringDeps {
  config: Config;
  logger: Pick<LoggerService, 'warn' | 'info' | 'debug'>;
  /** creates the scheduled task runner for the full scan, from the configured schedule */
  createTaskRunner(
    schedule: SchedulerServiceTaskScheduleDefinition,
  ): SchedulerServiceTaskRunner;
  urlReader: UrlReaderService;
  catalogApi: Pick<CatalogService, 'queryEntities' | 'getEntityByRef'>;
  auth: Pick<AuthService, 'getOwnServiceCredentials' | 'getPluginRequestToken'>;
  discovery: Pick<DiscoveryService, 'getBaseUrl'>;
  fetch: ConstructorParameters<typeof HttpOrgDirectory>[0]['fetch'];
  extraProviders: ScmProvider[];
  env: string | undefined;
  cwd: string;
}

/** Everything the module registers with the catalog, plus the hooks the scheduler calls. @public */
export interface DecisionRecordsCatalog {
  entityProvider: DecisionRecordEntityProvider;
  orgProvider: OrgEntityProvider;
  /** writes the repository facts (MET-REP-1); absent when `techInsights.repositoryInsights.enabled` is false */
  insightsProvider?: RepositoryInsightsProvider;
  processor: DecisionRecordProcessor;
  schedule: SchedulerServiceTaskScheduleDefinition;
  refreshOrgs(): Promise<void>;
  beforeRefresh(): Promise<void>;
  catalogSources(): Promise<CatalogRepoSource[]>;
  exists(entityRef: string): Promise<boolean>;
  scan: DecisionRecordEntityProviderScan;
}
/** Scans one discovered repo. @public */
export type DecisionRecordEntityProviderScan = (
  d: DiscoveredRepo,
  repoSlug: string,
  opts: { previousHeadSha?: string; force: boolean },
) => ReturnType<typeof scanRepo>;

/** Builds the providers and the processor from configuration and services (SPEC-03 §1). @public */
export function createDecisionRecordsCatalog(
  deps: WiringDeps,
): DecisionRecordsCatalog {
  const { config, logger, auth, catalogApi } = deps;
  const mc = readModuleConfig(config);
  const integrations = ScmIntegrations.fromConfig(config);

  const lifecycles = new LifecycleRegistry();
  mc.lifecycles.forEach(l => lifecycles.register(l));
  const templates = new TemplateRegistry();
  mc.templates.forEach(t => templates.register(t));
  applyTemplateLifecycles(templates, lifecycles, mc.templateLifecycles);

  const providers: ScmProvider[] = [...deps.extraProviders];
  let local: LocalRepoFiles | undefined;
  if (mc.localRepos.enabled && deps.env !== 'production') {
    const root = resolve(deps.cwd, mc.localRepos.root);
    providers.push(
      new LocalScmProvider({
        root,
        outDir: resolve(deps.cwd, mc.localRepos.outDir),
        salt: mc.salt,
        hostAlias: mc.localRepos.hostAlias,
        visibility: mc.localRepos.visibility,
      }),
    );
    local = new LocalRepoFiles(root);
    logger.info(
      `Decision records: scanning local checkouts under ${root} (development mode)`,
    );
  }
  // Reading GitHub uses the credentials Backstage already manages under integrations.github (ADR021): a GitHub
  // App for organisations, a read-only token for personal accounts.
  // ScmIntegrations always includes github.com, so this provider is always available.
  providers.push(
    new GithubScmProvider({
      integrations,
      salt: mc.salt,
      showLogins: mc.showLogins,
    }),
  );
  // Some repositories can be read live while the rest come from folders (SCM-LOC-6)
  const live = new Set(mc.localRepos.live);
  const isLive = (r: RepoRef) => live.has(`${r.owner}/${r.name}`);
  const files = routeRepoFiles({
    local,
    localHost: mc.localRepos.hostAlias,
    remote: new UrlReaderRepoFiles(deps.urlReader),
    live: isLive,
  });

  const serviceDirectory = (
    pluginId: string,
    paths: { units?: string; rules?: string },
  ) =>
    new HttpOrgDirectory({
      baseUrl: () => deps.discovery.getBaseUrl(pluginId),
      paths,
      token: async () =>
        (
          await auth.getPluginRequestToken({
            onBehalfOf: await auth.getOwnServiceCredentials(),
            targetPluginId: pluginId,
          })
        ).token,
      fetch: deps.fetch,
    });
  // Units come from the org-units plugin, rules from the decision-records backend and app-config. Either
  // source may be absent: a failing one is skipped, so decision records work without the org-units plugin.
  const directory = new MergedOrgDirectory(
    [
      new ConfigOrgDirectory({ orgRules: mc.orgRules }),
      serviceDirectory('org-units', { units: '/internal/units' }),
      serviceDirectory('decision-records', { rules: '/internal/org-rules' }),
    ],
    logger,
  );

  // The API usage of the providers goes to the decision-records backend, which shows it on the Health tab (CAT-USAGE-1)
  const publishUsage = createUsagePublisher({
    sources: providers as Array<ScmProvider & { usage?: () => HostUsage[] }>,
    logger,
    post: async body => {
      const { token } = await auth.getPluginRequestToken({
        onBehalfOf: await auth.getOwnServiceCredentials(),
        targetPluginId: 'decision-records',
      });
      return deps.fetch(
        `${await deps.discovery.getBaseUrl(
          'decision-records',
        )}/internal/scm-usage`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body,
        },
      );
    },
  });

  let units: OrgUnit[] = [];
  let rules: OrgRule[] = [];
  const cache = createParseCache();

  const catalogSources = async (): Promise<CatalogRepoSource[]> => {
    const credentials = await auth.getOwnServiceCredentials();
    const out: CatalogRepoSource[] = [];
    let cursor: string | undefined;
    do {
      const page = await catalogApi.queryEntities(
        cursor
          ? { cursor, limit: 500 }
          : {
              filter: [
                {
                  kind: OWNED_KINDS,
                  [`metadata.annotations.${ANNOTATION_SOURCE}`]:
                    CATALOG_FILTER_EXISTS,
                },
              ],
              fields: [
                'kind',
                'metadata.namespace',
                'metadata.name',
                'metadata.annotations',
              ],
              limit: 500,
            },
        { credentials },
      );
      for (const e of page.items) {
        out.push({
          entityRef: `${e.kind}:${e.metadata.namespace ?? 'default'}/${
            e.metadata.name
          }`.toLowerCase(),
          sourceLocation: e.metadata.annotations?.[ANNOTATION_SOURCE],
          adrLocation: e.metadata.annotations?.[ANNOTATION_ADR],
        });
      }
      cursor = page.pageInfo.nextCursor;
    } while (cursor);
    return out;
  };

  const beforeRefresh = async () => {
    [units, rules] = await Promise.all([
      directory.listOrgUnits(),
      directory.listOrgRules(),
    ]);
  };

  const scan: DecisionRecordEntityProviderScan = async (d, repoSlug, opts) => {
    const provider = providers.find(
      p =>
        p.type === d.repo.scm &&
        p.supports(d.repo.host) &&
        !(isLive(d.repo) && p instanceof LocalScmProvider),
    );
    if (!provider) {
      throw new Error(`no SCM provider is registered for ${d.repo.host}`);
    }
    try {
      return await scanRepo(
        d.repo,
        {
          provider,
          files,
          templates,
          lifecycles,
          policy: mc.rules,
          stubs: mc.stubs,
          app: mc.appDefaults,
          units,
          rules,
          inlineConfig: d.inlineConfig,
          namespace: mc.namespace,
          repoSlug,
          cache,
          logger,
        },
        opts,
      );
    } finally {
      // whatever the scan did, the numbers so far are worth showing
      await publishUsage();
    }
  };

  const entityProvider = new DecisionRecordEntityProvider({
    taskRunner: deps.createTaskRunner(mc.schedule),
    logger,
    concurrency: mc.concurrency,
    beforeRefresh,
    discover: () =>
      discoverRepos({
        config: mc,
        integrations,
        providers,
        catalogSources,
        logger,
      }),
    scan,
  });

  const exists = async (ref: string) => {
    const found = await catalogApi.getEntityByRef(ref, {
      credentials: await auth.getOwnServiceCredentials(),
    });
    return (
      found !== undefined &&
      found.metadata.annotations?.['decisions.backstage.io/managed-by'] !==
        'decision-records'
    );
  };
  const orgProvider = new OrgEntityProvider({
    directory,
    logger,
    exists,
    onShadowed: id =>
      logger.info(
        `Org unit "${id}" is defined in YAML elsewhere; the YAML definition wins`,
      ),
  });

  const insightsProvider = mc.insights.enabled
    ? new RepositoryInsightsProvider({
        taskRunner: deps.createTaskRunner(mc.schedule),
        logger,
        settings: mc.insights,
        listComponents: () =>
          listComponents({
            catalogApi,
            credentials: () => auth.getOwnServiceCredentials(),
            integrations,
          }),
        providerFor: host => providers.find(p => p.supports(host)),
        quality: mc.insights.quality
          ? createQualityReader(mc.insights.quality, deps.fetch)
          : undefined,
      })
    : undefined;

  return {
    entityProvider,
    orgProvider,
    insightsProvider,
    processor: new DecisionRecordProcessor({
      lifecycles,
      taxonomy: mc.taxonomy,
    }),
    schedule: mc.schedule,
    refreshOrgs: async () => {
      await orgProvider.refresh();
      await publishUsage();
    },
    beforeRefresh,
    catalogSources,
    exists,
    scan,
  };
}
