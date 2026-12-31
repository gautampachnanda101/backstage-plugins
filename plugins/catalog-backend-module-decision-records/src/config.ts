import {
  readSchedulerServiceTaskScheduleDefinitionFromConfig,
  SchedulerServiceTaskScheduleDefinition,
} from '@backstage/backend-plugin-api';
import type { Config } from '@backstage/config';
import { InputError } from '@backstage/errors';
import { z } from 'zod';
import {
  RepoConfig,
  lifecycleSchema,
  repoConfigSchema,
  RulesConfig,
  rulesConfigSchema,
  templateSchema,
} from '@gpachnanda/plugin-decision-records-common';
import type {
  AppDefaults,
  DiscoveryTarget,
  OrgRule,
} from '@gpachnanda/plugin-decision-records-node';
import { StubsConfig, stubsFromConfig } from './scan/stubs';

const NAME = /^[a-z0-9]([-a-z0-9_.]*[a-z0-9])?$/i;
const kinds = z
  .object({ ADR: z.string().optional(), RFC: z.string().optional() })
  .default({});

const repoEntry = z.object({
  url: z.string().url(),
  ref: z.string().optional(),
  config: repoConfigSchema.optional(),
});
const target = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('github-org'),
    host: z.string(),
    org: z.string(),
    topics: z.array(z.string()).optional(),
  }),
  z.object({
    kind: z.literal('gitlab-group'),
    host: z.string(),
    group: z.string(),
    includeSubgroups: z.boolean().default(true),
  }),
  z.object({
    kind: z.literal('bitbucket-workspace'),
    host: z.string(),
    workspace: z.string(),
    project: z.string().optional(),
  }),
  z.object({
    kind: z.literal('azure-project'),
    host: z.string(),
    organization: z.string(),
    project: z.string(),
  }),
]);

const schema = z.object({
  catalog: z
    .object({ namespace: z.string().regex(NAME).default('default') })
    .default({}),
  discovery: z
    .object({
      concurrency: z.number().int().min(1).max(64).default(8),
      repos: z
        .array(
          z.union([
            z
              .string()
              .url()
              .transform(url => ({ url })),
            repoEntry,
          ]),
        )
        .default([]),
      exclude: z.array(z.string()).default([]),
      targets: z.array(target).default([]),
    })
    .default({}),
  defaults: z
    .object({
      authoring: z
        .object({
          mode: z.enum(['readonly', 'pr', 'db']).default('pr'),
          target: z.enum(['central', 'component', 'ask']).default('ask'),
        })
        .default({}),
      templates: kinds,
      lifecycles: kinds,
      // a template id to the id of the lifecycle that reads its records' status (COM-REG-6)
      templateLifecycles: z.record(z.string(), z.string()).default({}),
    })
    .default({}),
  scan: z
    .object({
      // redirect stubs are left out of the catalog (CAT-SCAN-11)
      stubs: z
        .object({
          enabled: z.boolean().optional(),
          maxChars: z.number().int().min(1).optional(),
          patterns: z.array(z.string()).optional(),
        })
        .default({}),
    })
    .default({}),
  lifecycles: z.array(lifecycleSchema).default([]),
  templates: z.array(templateSchema).default([]),
  taxonomy: z.object({ tags: z.array(z.string()).optional() }).default({}),
  rules: rulesConfigSchema.optional(),
  publishers: z
    .object({
      confluence: z
        .object({
          enabled: z.boolean().default(false),
          mode: z.enum(['auto', 'manual']).default('auto'),
          allowedSpaces: z.array(z.string()).default([]),
          defaultSpace: z.string().optional(),
        })
        .default({}),
    })
    .default({}),
  privacy: z
    .object({
      identitySalt: z.string().min(8),
      // keep the clear GitHub login next to each hash, so engagement views can name people (ADR026)
      showLogins: z.boolean().default(true),
    })
    .default({} as { identitySalt: string; showLogins: boolean }),
  dev: z
    .object({
      localRepos: z
        .object({
          enabled: z.boolean().default(false),
          root: z.string().default('./fixtures/repos'),
          outDir: z.string().default('./fixtures/out'),
          hostAlias: z.string().default('github.com'),
          visibility: z.enum(['public', 'internal', 'private']).optional(),
          // repositories read from the real provider while the rest come from folders (SCM-LOC-6)
          live: z
            .array(z.string().regex(/^[^/\s]+\/[^/\s]+$/, 'must be owner/name'))
            .default([]),
        })
        .default({}),
    })
    .default({}),
  orgRules: z
    .array(
      z.object({
        unit: z.string(),
        kind: z.enum([
          'central-path',
          'github-topic',
          'gitlab-group',
          'bitbucket-project',
          'azure-project',
        ]),
        value: z.string(),
        priority: z.number().optional(),
      }),
    )
    .default([]),
});

/** The validated, defaulted configuration of the catalog module. @public */
export interface ModuleConfig {
  namespace: string;
  concurrency: number;
  repos: Array<{ url: string; ref?: string; config?: RepoConfig }>;
  exclude: string[];
  targets: DiscoveryTarget[];
  schedule: SchedulerServiceTaskScheduleDefinition;
  appDefaults: AppDefaults;
  /** a template id to the id of the lifecycle that reads its records' status, in place of the template's own (COM-REG-6) */
  templateLifecycles: Record<string, string>;
  lifecycles: z.infer<typeof lifecycleSchema>[];
  templates: z.infer<typeof templateSchema>[];
  taxonomy?: string[];
  /** checks at the level of all records, a kind and a type (see `resolveRules`) */
  rules?: RulesConfig;
  /** which short files are redirect stubs and are left out (CAT-SCAN-11) */
  stubs: StubsConfig;
  salt: string;
  /** keep the clear GitHub login next to each hash (ADR026) */
  showLogins: boolean;
  localRepos: {
    enabled: boolean;
    root: string;
    outDir: string;
    hostAlias: string;
    visibility?: 'public' | 'internal' | 'private';
    live: string[];
  };
  /** `techInsights.repositoryInsights` (MET-REP-8) */
  insights: {
    enabled: boolean;
    windowDays: number;
    staleBranchDays: number;
    hotspotCount: number;
    maxRepositories: number;
    refreshHours: number;
    concurrency: number;
    quality?: { kind: 'sonarqube' | 'codecov'; url: string; token: string };
  };
  orgRules: Array<{
    unit: string;
    kind: OrgRule['kind'];
    value: string;
    priority?: number;
  }>;
}

const DEFAULT_SCHEDULE: SchedulerServiceTaskScheduleDefinition = {
  frequency: { minutes: 30 },
  timeout: { minutes: 25 },
  initialDelay: { seconds: 15 },
};

/** `techInsights.repositoryInsights`: the windows, thresholds and limits of the repository facts (MET-REP-8, ADR018). */
const insightsSchema = z
  .object({
    enabled: z.boolean().default(true),
    windowDays: z.number().int().min(7).max(365).default(90),
    staleBranchDays: z.number().int().min(1).max(365).default(30),
    hotspotCount: z.number().int().min(1).max(50).default(10),
    maxRepositories: z.number().int().min(1).max(1000).default(200),
    refreshHours: z.number().int().min(1).max(168).default(24),
    concurrency: z.number().int().min(1).max(16).default(4),
    // off unless both a URL and a token are given (MET-REP-9, ADR019)
    quality: z
      .object({
        kind: z.enum(['sonarqube', 'codecov']),
        url: z.string().url(),
        token: z.string().min(1),
      })
      .optional(),
  })
  .default({});

/** Reads and validates `decisionRecords.*`; fails fast with the offending path (BE-CFG-1). @public */
export function readModuleConfig(config: Config): ModuleConfig {
  const parsed = schema.safeParse(config.getOptional('decisionRecords') ?? {});
  if (!parsed.success) {
    const issues = parsed.error.issues.map(
      i => `decisionRecords.${i.path.join('.')}: ${i.message}`,
    );
    throw new InputError(
      `Invalid decision-records configuration. ${issues.join('; ')}`,
    );
  }
  const c = parsed.data;
  const insights = insightsSchema.safeParse(
    config.getOptional('techInsights.repositoryInsights') ?? {},
  );
  if (!insights.success) {
    const issues = insights.error.issues.map(
      i => `techInsights.repositoryInsights.${i.path.join('.')}: ${i.message}`,
    );
    throw new InputError(
      `Invalid repository insights configuration. ${issues.join('; ')}`,
    );
  }
  let stubs: StubsConfig;
  try {
    stubs = stubsFromConfig(c.scan.stubs);
  } catch (e) {
    throw new InputError(
      `Invalid decision-records configuration. ${(e as Error).message}`,
    );
  }
  const scheduleConfig = config.getOptionalConfig('decisionRecords.schedule');
  return {
    namespace: c.catalog.namespace,
    concurrency: c.discovery.concurrency,
    repos: c.discovery.repos,
    exclude: c.discovery.exclude,
    targets: c.discovery.targets as DiscoveryTarget[],
    schedule: scheduleConfig
      ? readSchedulerServiceTaskScheduleDefinitionFromConfig(scheduleConfig)
      : DEFAULT_SCHEDULE,
    appDefaults: {
      authoring: c.defaults.authoring,
      templates: {
        ADR: 'madr-4-full',
        RFC: 'rfc-rust',
        ...stripUndefined(c.defaults.templates),
      },
      lifecycles: stripUndefined(c.defaults.lifecycles),
      confluence: { ...c.publishers.confluence, allowPrivate: false },
    },
    templateLifecycles: c.defaults.templateLifecycles,
    lifecycles: c.lifecycles,
    templates: c.templates,
    taxonomy: c.taxonomy.tags,
    rules: c.rules,
    stubs,
    salt: c.privacy.identitySalt,
    showLogins: c.privacy.showLogins,
    localRepos: c.dev.localRepos,
    orgRules: c.orgRules,
    insights: insights.data,
  };
}

function stripUndefined<T extends Record<string, string | undefined>>(
  o: T,
): Partial<Record<keyof T, string>> {
  return Object.fromEntries(
    Object.entries(o).filter(([, v]) => v !== undefined),
  ) as Partial<Record<keyof T, string>>;
}
