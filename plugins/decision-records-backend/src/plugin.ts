import type {
  AuditorService,
  BackstageCredentials,
  CacheService,
} from '@backstage/backend-plugin-api';
import type { Config } from '@backstage/config';
import type { CatalogService } from '@backstage/plugin-catalog-node';
import {
  coreServices,
  createBackendPlugin,
  readSchedulerServiceTaskScheduleDefinitionFromConfig,
  resolvePackagePath,
} from '@backstage/backend-plugin-api';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import { eventsServiceRef } from '@backstage/plugin-events-node';
import {
  FindingCatalogue,
  type Registries,
  decisionRecordPublishPermission,
  decisionRecordsPermissions,
  findingsConfigSchema,
  registriesFromConfig,
} from '@gpachnanda/plugin-decision-records-common';
import { InputError } from '@backstage/errors';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { ScmIntegrations } from '@backstage/integration';
import {
  RepoRef,
  ScmProviderRegistry,
  decisionAuthoringScmExtensionPoint,
  decisionPublishersExtensionPoint,
  decisionRenderersExtensionPoint,
  type DecisionRecordPublisher,
  type DiagramRenderer,
  fileUrl,
  parseRepoUrl,
} from '@gpachnanda/plugin-decision-records-node';
import { resolve as resolvePath } from 'node:path';
import { ActionCatalogue, actionsFromConfig } from './metrics/actions';
import { complianceFromConfig } from './metrics/compliance';
import { attentionFromConfig } from './metrics/attention';
import { impactFromConfig } from './metrics/impact';
import { slaFromConfig } from './metrics/sla';
import { createRouter } from './router/createRouter';
import { publishRouter } from './router/publishRouter';
import {
  PublishService,
  configuredPublishers,
  publisherConfig,
} from './services/PublishService';
import { PublishStateStore } from './services/PublishStateStore';
import { AuthoringService } from './services/AuthoringService';
import { HEALTH_CHECK_IDS, weightsFromConfig } from './metrics/computeHealth';
import { overridesFromConfig, pageNotesFromConfig } from './metrics/texts';
import { tableSettingsFromConfig } from './tables';
import { MetricsService } from './services/MetricsService';
import { OrgRuleService } from './services/OrgRuleService';
import { OrgUnitsClient } from './services/OrgUnitsClient';
import { SavedSearchService } from './services/SavedSearchService';
import { RecordBodyService } from './services/RecordBodyService';
import { CatalogVisibility } from './services/CatalogVisibility';
import { createAssetReader } from './services/assetReader';
import { createBodyReader } from './services/bodyReader';
import { DiagramService } from './services/DiagramService';
import { ScmUsageStore } from './services/scmUsage';

const RENDER_CACHE_MS = 24 * 60 * 60 * 1000;

/**
 * Backend for the decision-records plugin: org units, templates, lifecycles and health and adoption metrics.
 * @public
 */
export const decisionRecordsPlugin = createBackendPlugin({
  pluginId: 'decision-records',
  register(env) {
    // Provider modules (GitHub, GitLab, local checkouts ...) add themselves here.
    const scm = new ScmProviderRegistry();
    env.registerExtensionPoint(decisionAuthoringScmExtensionPoint, {
      addScmProvider: p => scm.register(p),
    });
    // Publisher modules (Confluence ...) add themselves here.
    const publishers = new Map<string, DecisionRecordPublisher>();
    env.registerExtensionPoint(decisionPublishersExtensionPoint, {
      addPublisher: p => {
        publishers.set(p.id, p);
      },
    });
    // Renderer modules (Kroki ...) add themselves here; without one, diagrams are published as source.
    const renderers: DiagramRenderer[] = [];
    env.registerExtensionPoint(decisionRenderersExtensionPoint, {
      addRenderer: r => {
        renderers.push(r);
      },
    });
    env.registerInit({
      deps: {
        config: coreServices.rootConfig,
        database: coreServices.database,
        httpRouter: coreServices.httpRouter,
        httpAuth: coreServices.httpAuth,
        userInfo: coreServices.userInfo,
        auth: coreServices.auth,
        discovery: coreServices.discovery,
        logger: coreServices.logger,
        permissions: coreServices.permissions,
        permissionsRegistry: coreServices.permissionsRegistry,
        auditor: coreServices.auditor,
        cache: coreServices.cache,
        urlReader: coreServices.urlReader,
        catalog: catalogServiceRef,
        events: eventsServiceRef,
        scheduler: coreServices.scheduler,
      },
      async init({
        config,
        database,
        httpRouter,
        httpAuth,
        userInfo,
        auth,
        discovery,
        logger,
        permissions,
        permissionsRegistry,
        auditor,
        cache,
        urlReader,
        catalog,
        events,
        scheduler,
      }) {
        const knex = await database.getClient();
        await knex.migrate.latest({
          directory: resolvePackagePath(
            '@gpachnanda/plugin-decision-records-backend',
            'migrations',
          ),
        });
        permissionsRegistry.addPermissions(decisionRecordsPermissions);

        const registries = registriesFromConfig({
          lifecycles: config.getOptional('decisionRecords.lifecycles'),
          templates: config.getOptional('decisionRecords.templates'),
          defaults: config.getOptional('decisionRecords.defaults'),
        } as Parameters<typeof registriesFromConfig>[0]);
        const findings = new FindingCatalogue(
          findingsConfigSchema.parse(
            config.getOptional('decisionRecords.findings') ?? {},
          ),
        );
        const orgUnits = new OrgUnitsClient({
          baseUrl: () => discovery.getBaseUrl('org-units'),
          token: async () =>
            (
              await auth.getPluginRequestToken({
                onBehalfOf: await auth.getOwnServiceCredentials(),
                targetPluginId: 'org-units',
              })
            ).token,
          fetch: (url, init) => fetch(url, init),
          logger,
        });
        const orgRules = new OrgRuleService(
          knex,
          id => orgUnits.exists(id),
          events,
        );
        const staleProposalDays = config.getOptionalNumber(
          'decisionRecords.metrics.staleProposalDays',
        );
        const weights = weightsFromConfig(
          config.has('decisionRecords.metrics.weights')
            ? config.get('decisionRecords.metrics.weights')
            : undefined,
        );
        const healthTexts = overridesFromConfig(
          config.has('decisionRecords.metrics.checks')
            ? config.get('decisionRecords.metrics.checks')
            : undefined,
          'decisionRecords.metrics.checks',
          HEALTH_CHECK_IDS,
          false,
        );
        const metrics = new MetricsService({
          catalog: catalog as never,
          credentials: () => auth.getOwnServiceCredentials(),
          units: () => orgUnits.list(),
          staleProposalDays,
          weights,
          healthTexts,
          ttlMs:
            (config.getOptionalNumber('decisionRecords.metrics.cacheSeconds') ??
              60) * 1000,
        });

        const dev = config.getOptionalConfig('decisionRecords.dev.localRepos');
        const local =
          dev?.getOptionalBoolean('enabled') &&
          process.env.NODE_ENV !== 'production'
            ? {
                root: resolvePath(dev.getString('root')),
                hostAlias: dev.getOptionalString('hostAlias') ?? 'github.com',
                // read from the real provider although the rest come from folders (SCM-LOC-6)
                live: dev.getOptionalStringArray('live') ?? [],
              }
            : undefined;
        const bodies = new RecordBodyService(
          catalog as never,
          createBodyReader({ urlReader: urlReader as never, local }),
        );

        const authoring = buildAuthoring({
          config,
          registries,
          scm,
          cache,
          auditor,
          catalog,
          credentials: () => auth.getOwnServiceCredentials(),
        });

        const diagrams = new DiagramService({
          renderers: () => renderers,
          asset: createAssetReader({ urlReader: urlReader as never, local }),
          logger,
          cache: {
            get: async key => (await cache.get(key)) as string | undefined,
            set: async (key, value) => {
              await cache.set(key, value, { ttl: RENDER_CACHE_MS });
            },
          },
        });
        const publishing = new PublishService({
          diagrams: (markdown, location) => diagrams.build(markdown, location),
          publisher: id => publishers.get(id),
          publisherIds: () => [...publishers.keys()],
          configured: () => configuredPublishers(config),
          config: id => publisherConfig(config, id),
          catalog: catalog as never,
          body: (credentials, kind, namespace, name) =>
            bodies.get(credentials, kind, namespace, name),
          units: () => orgUnits.list(),
          lifecycles: registries.lifecycles,
          scmOf: host =>
            scm.all().find(p => p.supports(host))?.type ?? 'github',
          store: new PublishStateStore(knex),
          audit: async (entityRef, target, result) => {
            const event = await auditor.createEvent({
              eventId: 'record-publish',
              severityLevel: 'medium',
              meta: { entityRef, target, status: result.status },
            });
            if (result.status === 'failed') {
              await event.fail({ error: new Error(result.reason ?? 'failed') });
            } else {
              await event.success();
            }
          },
          permitted: async (credentials, entityRefs) =>
            (
              await permissions.authorize(
                entityRefs.map(resourceRef => ({
                  permission: decisionRecordPublishPermission,
                  resourceRef,
                })),
                { credentials },
              )
            ).map(d => d.result === AuthorizeResult.ALLOW),
          sleep: ms => new Promise(resolve => setTimeout(resolve, ms)),
          logger,
        });
        for (const id of publishers.keys()) {
          const schedule = config.has(
            `decisionRecords.publishers.${id}.schedule`,
          )
            ? readSchedulerServiceTaskScheduleDefinitionFromConfig(
                config.getConfig(`decisionRecords.publishers.${id}.schedule`),
              )
            : { frequency: { minutes: 10 }, timeout: { minutes: 10 } };
          await scheduler.scheduleTask({
            id: `decision-records-publish-${id}`,
            ...schedule,
            fn: async () => {
              const credentials = await auth.getOwnServiceCredentials();
              await publishing.autoPublish(credentials, id);
              // after publishing, so a page just rewritten gets its banner back in the same run
              await publishing.retireSuperseded(credentials, id);
            },
          });
        }
        httpRouter.use(publishRouter({ httpAuth, permissions, publishing }));

        httpRouter.addAuthPolicy({ path: '/health', allow: 'unauthenticated' });
        httpRouter.use(
          createRouter({
            httpAuth,
            permissions,
            visibility: new CatalogVisibility(catalog as never),
            userRef: async c =>
              auth.isPrincipal(c, 'user')
                ? (await userInfo.getUserInfo(c)).userEntityRef
                : 'service:default/decision-records',
            units: () => orgUnits.list(),
            rules: orgRules,
            savedSearches: new SavedSearchService(knex),
            metrics,
            bodies,
            lifecycles: registries.lifecycles,
            templates: registries.templates,
            authoring,
            findings,
            usage: new ScmUsageStore(),
            dataSource: dataSourceOf(local),
            scoring: { weights, staleProposalDays },
            healthTexts,
            tables: tableSettingsFromConfig(
              config.has('decisionRecords.tables')
                ? config.get('decisionRecords.tables')
                : undefined,
            ),
            pageNotes: pageNotesFromConfig(
              config.has('decisionRecords.metrics.pages')
                ? config.get('decisionRecords.metrics.pages')
                : undefined,
            ),
            now: () => new Date(),
            attention: attentionFromConfig(
              config.has('decisionRecords.metrics.attention')
                ? config.get('decisionRecords.metrics.attention')
                : undefined,
            ),
            impact: impactFromConfig(
              config.has('decisionRecords.metrics.impact')
                ? config.get('decisionRecords.metrics.impact')
                : undefined,
            ),
            sla: slaFromConfig(
              config.has('decisionRecords.metrics.reviewSla')
                ? config.get('decisionRecords.metrics.reviewSla')
                : undefined,
            ),
            compliance: complianceFromConfig(
              config.has('decisionRecords.metrics.compliance')
                ? config.get('decisionRecords.metrics.compliance')
                : undefined,
            ),
            actions: new ActionCatalogue(
              actionsFromConfig(
                config.has('decisionRecords.metrics.actions')
                  ? config.get('decisionRecords.metrics.actions')
                  : undefined,
              ),
            ),
            showLogins:
              config.getOptionalBoolean('decisionRecords.privacy.showLogins') ??
              true,
          }),
        );
      },
    });
  },
});

const NUMBER_PAGES = 10;

/** `host/owner/name` as a repository reference. */
function parseRepoKey(key: string, scm: ScmProviderRegistry): RepoRef {
  const [host, ...rest] = key.split('/');
  const name = rest.pop();
  if (!host || !name || !rest.length)
    throw new InputError(`"${key}" is not a repository like host/owner/name`);
  const provider = scm.all().find(p => p.supports(host));
  if (!provider)
    throw new InputError(`No source control integration handles "${host}"`);
  return { scm: provider.type, host, owner: rest.join('/'), name };
}

function buildAuthoring(o: {
  config: Config;
  registries: Registries;
  scm: ScmProviderRegistry;
  cache: CacheService;
  auditor: AuditorService;
  catalog: CatalogService;
  credentials: () => Promise<BackstageCredentials>;
}): AuthoringService {
  const { config, scm, cache, auditor, catalog } = o;
  const integrations = ScmIntegrations.fromConfig(config);
  const alias =
    config.getOptionalString('decisionRecords.dev.localRepos.hostAlias') ??
    'github.com';
  const central = config.getOptionalString(
    'decisionRecords.authoring.centralRepo',
  );
  const sourceRepo = (location: string): RepoRef | undefined => {
    const url = location.replace(/^url:/, '');
    // `local://<owner>/<name>/` is how the demo refers to checkouts on disk
    if (url.startsWith('local://')) {
      const [owner, name] = url.slice('local://'.length).split('/');
      return name
        ? { ...parseRepoKey(`${alias}/${owner}/${name}`, scm) }
        : undefined;
    }
    return parseRepoUrl(url, integrations);
  };

  return new AuthoringService({
    scm,
    lifecycles: o.registries.lifecycles,
    templates: o.registries.templates,
    mode:
      (config.getOptionalString('decisionRecords.authoring.mode') as
        | 'readonly'
        | 'pr'
        | 'db'
        | undefined) ?? 'pr',
    allowedRepos: (
      config.getOptionalStringArray('decisionRecords.authoring.allowedRepos') ??
      []
    ).map(r => r.toLowerCase()),
    resolveRepo: async (req, which) => {
      if (which === 'central') {
        const key = req.centralRepo ?? central;
        if (!key) throw new InputError('No central repository is configured');
        return parseRepoKey(key, scm);
      }
      if (!req.componentRef)
        throw new InputError(
          'A component is needed to propose in its repository',
        );
      const entity = await catalog.getEntityByRef(req.componentRef, {
        credentials: await o.credentials(),
      });
      const location =
        entity?.metadata.annotations?.['backstage.io/source-location'];
      const repo = location ? sourceRepo(location) : undefined;
      if (!repo)
        throw new InputError(
          `${req.componentRef} has no repository the plugin can write to`,
        );
      return repo;
    },
    existingNumbers: async (repo, kind) => {
      const needle = `${repo.owner}/${repo.name}`.toLowerCase();
      const numbers: number[] = [];
      let cursor: string | undefined;
      for (let page = 0; page < NUMBER_PAGES; page += 1) {
        const res = await catalog.queryEntities(
          {
            ...(cursor ? { cursor } : { filter: { kind }, limit: 200 }),
            fields: ['spec.number', 'metadata.annotations'],
          } as never,
          { credentials: await o.credentials() },
        );
        for (const e of res.items) {
          const at =
            e.metadata.annotations?.['backstage.io/managed-by-location'];
          const n = (e.spec as { number?: number } | undefined)?.number;
          if (n && at?.toLowerCase().includes(needle)) numbers.push(n);
        }
        cursor = res.pageInfo.nextCursor;
        if (!cursor) break;
      }
      return numbers;
    },
    cache: {
      get: key => cache.get(key),
      set: async (key, value, opts) => {
        await cache.set(key, value as never, { ttl: opts.ttl });
      },
    },
    audit: async (eventId, meta) => {
      const event = await auditor.createEvent({
        eventId,
        severityLevel: 'medium',
        meta: meta as never,
      });
      await event.success();
    },
    recordUrl: (repo, branch, path) => fileUrl(repo, branch, path),
    now: () => new Date(),
  });
}

function dataSourceOf(
  local: { live: string[] } | undefined,
): 'demo' | 'scm' | 'mixed' {
  if (!local) return 'scm';
  return local.live.length ? 'mixed' : 'demo';
}
