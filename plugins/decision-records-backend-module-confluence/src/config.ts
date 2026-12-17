import type { Config } from '@backstage/config';
import { InputError } from '@backstage/errors';
import { DIAGRAM_TYPES } from '@gpachnanda/plugin-decision-records-common';
import { z } from 'zod';

/** How the module signs in. The secret never leaves this object (NODE-SEC-1). */
export type ConfluenceAuth =
  | { kind: 'cloud'; email: string; apiToken: string }
  | { kind: 'cloud-oauth'; clientId: string; clientSecret: string }
  | { kind: 'datacenter'; pat: string };

export interface ConfluenceSettings {
  enabled: boolean;
  /** The site, as readers open it: published pages link here. */
  baseUrl: string;
  /** Where the API is called: the site, or Atlassian's gateway when a cloud id is set. */
  apiUrl: string;
  deployment: 'cloud' | 'datacenter';
  auth: ConfluenceAuth;
  allowedSpaces: string[];
  defaultSpace?: string;
  mode: 'auto' | 'manual';
  /** Read by the backend's publish job with Backstage's schedule reader; absent means every 10 minutes. */
  schedule?: unknown;
  labels: string[];
  pageTree: string;
  titlePattern: string;
  /** digits a record number is padded to, so titles sort in number order */
  numberWidth: number;
  onDrift: 'overwrite-and-audit' | 'stop';
  lockEdits: boolean;
  useDrawioMacro: boolean;
  /** Where readers reach Backstage, when it is not `app.baseUrl`. */
  backstageUrl?: string;
  diagramMacros?: Partial<
    Record<string, { name: string; parameters?: Record<string, string> }>
  >;
  concurrency: number;
  privateRepos: {
    publish: boolean;
    access: 'groups' | 'space';
    groups: string[];
  };
}

const groupNames = z.array(z.string().min(1).max(255)).max(20);

const spaceKey = z.string().regex(/^[A-Za-z0-9~_-]{1,255}$/);

/** A macro or parameter name goes into the page unescaped, so it is limited to plain characters. */
const macroName = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/);

const schema = z
  .object({
    type: z.literal('confluence').optional(),
    units: z.array(z.string().min(1).max(255)).min(1).max(200).optional(),
    enabled: z.boolean().default(false),
    baseUrl: z.string().url(),
    deployment: z.enum(['cloud', 'datacenter']).default('cloud'),
    auth: z.object({
      cloud: z
        .object({
          // it goes into the API address, so it is limited to plain characters
          cloudId: z
            .string()
            .regex(/^[A-Za-z0-9-]{1,64}$/)
            .optional(),
          email: z.string().min(1).optional(),
          apiToken: z.string().min(1).optional(),
          oauth: z
            .object({
              clientId: z.string().min(1),
              clientSecret: z.string().min(1),
            })
            .strict()
            .optional(),
        })
        .strict()
        .optional(),
      datacenter: z.object({ pat: z.string().min(1) }).optional(),
    }),
    allowedSpaces: z.array(spaceKey),
    defaultSpace: spaceKey.optional(),
    mode: z.enum(['auto', 'manual']).default('manual'),
    schedule: z.unknown().optional(),
    labels: z
      .array(z.string().min(1).max(255))
      .max(20)
      .default(['architecture-decision', 'backstage-managed']),
    pageTree: z.string().min(1).default('{org}/{subOrg}/{team}/{repo}'),
    titlePattern: z.string().min(1).default('{unit}-{KIND}-{number} {title}'),
    numberWidth: z.number().int().min(1).max(10).default(4),
    onDrift: z
      .enum(['overwrite-and-audit', 'stop'])
      .default('overwrite-and-audit'),
    lockEdits: z.boolean().default(false),
    useDrawioMacro: z.boolean().default(false),
    backstageUrl: z
      .string()
      .url()
      .regex(/^https?:/)
      .optional(),
    concurrency: z.number().int().min(1).max(10).default(2),
    privateRepos: z
      .object({
        publish: z.boolean().default(false),
        access: z.enum(['groups', 'space']).default('groups'),
        groups: groupNames.default([]),
      })
      .strict()
      .prefault({}),
    diagramMacros: z
      .partialRecord(
        z.enum(DIAGRAM_TYPES),
        z
          .object({
            name: macroName,
            parameters: z.record(macroName, z.string()).optional(),
          })
          .strict(),
      )
      .optional(),
    orgs: z
      .record(
        z.string(),
        z
          .object({
            space: spaceKey.optional(),
            parentPageId: z
              .string()
              .regex(/^\d{1,20}$/)
              .optional(),
            readGroups: groupNames.min(1).optional(),
          })
          .strict(),
      )
      .optional(),
  })
  .strict();

function trimSlashes(value: string): string {
  let end = value.length;
  while (end > 0 && value[end - 1] === '/') end--;
  return value.slice(0, end);
}

const isLocal = (u: URL) =>
  u.hostname === 'localhost' || u.hostname === '127.0.0.1';

/** One way to sign in to Cloud: an account's email and API token, or an OAuth client (CONF-CFG-8). */
function cloudAuth(
  at: string,
  cloud: z.infer<typeof schema>['auth']['cloud'],
): ConfluenceAuth {
  const { email, apiToken, oauth, cloudId } = cloud ?? {};
  if (oauth && !email && !apiToken) {
    if (!cloudId) {
      throw new InputError(`${at}.auth.cloud.cloudId is required with oauth`);
    }
    return { kind: 'cloud-oauth', ...oauth };
  }
  if (!oauth && email && apiToken) {
    return { kind: 'cloud', email, apiToken };
  }
  throw new InputError(
    `${at}.auth.cloud needs either email and apiToken, or oauth (clientId and clientSecret), when deployment is cloud`,
  );
}

function authFor(
  at: string,
  deployment: 'cloud' | 'datacenter',
  auth: z.infer<typeof schema>['auth'],
): ConfluenceAuth {
  if (deployment === 'cloud') {
    return cloudAuth(at, auth.cloud);
  }
  if (!auth.datacenter) {
    throw new InputError(
      `${at}.auth.datacenter (pat) is required when deployment is datacenter`,
    );
  }
  return { kind: 'datacenter', ...auth.datacenter };
}

/**
 * The ids of the Confluence instances app-config names: `confluence`, and every publisher of `type: confluence`
 * (CONF-CFG-10).
 */
export function confluenceInstances(config: Config): string[] {
  const publishers = config.getOptionalConfig('decisionRecords.publishers');
  return (publishers?.keys() ?? []).filter(
    id =>
      id === 'confluence' ||
      publishers?.getConfig(id).getOptionalString('type') === 'confluence',
  );
}

/**
 * Reads and validates one instance, `decisionRecords.publishers.<id>` (CONF-CFG-1). Returns nothing when the section
 * is absent. Errors name the setting and never repeat a value, so a token cannot reach a log through them.
 */
export function confluenceSettingsFromConfig(
  config: Config,
  id = 'confluence',
): ConfluenceSettings | undefined {
  const at = `decisionRecords.publishers.${id}`;
  const raw = config.getOptional(at);
  if (raw === undefined) return undefined;
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new InputError(
      `${at}.${issue.path.join('.') || 'auth'} is not valid: ${issue.message}`,
    );
  }
  const c = parsed.data;
  const url = new URL(c.baseUrl);
  if (url.protocol !== 'https:' && !isLocal(url)) {
    throw new InputError(`${at}.baseUrl must use https`);
  }
  if (c.enabled && c.allowedSpaces.length === 0) {
    throw new InputError(
      `${at}.allowedSpaces must list at least one space while the publisher is enabled`,
    );
  }
  if (c.defaultSpace && !c.allowedSpaces.includes(c.defaultSpace)) {
    throw new InputError(`${at}.defaultSpace must be one of allowedSpaces`);
  }
  for (const [org, to] of Object.entries(c.orgs ?? {})) {
    if (to.space && !c.allowedSpaces.includes(to.space)) {
      throw new InputError(
        `${at}.orgs.${org}.space must be one of allowedSpaces`,
      );
    }
  }
  const { publish, access, groups } = c.privateRepos;
  const orgGroups = Object.values(c.orgs ?? {}).some(o => o.readGroups);
  if (publish && access === 'groups' && groups.length === 0 && !orgGroups) {
    throw new InputError(
      `${at}.privateRepos.groups (or orgs.<unit>.readGroups) must name who may read private records, unless access is space`,
    );
  }
  return {
    enabled: c.enabled,
    privateRepos: c.privateRepos,
    baseUrl: trimSlashes(c.baseUrl),
    apiUrl: c.auth.cloud?.cloudId
      ? `https://api.atlassian.com/ex/confluence/${c.auth.cloud.cloudId}/wiki`
      : trimSlashes(c.baseUrl),
    deployment: c.deployment,
    auth: authFor(at, c.deployment, c.auth),
    allowedSpaces: c.allowedSpaces,
    defaultSpace: c.defaultSpace,
    mode: c.mode,
    schedule: c.schedule,
    labels: c.labels,
    pageTree: c.pageTree,
    titlePattern: c.titlePattern,
    numberWidth: c.numberWidth,
    onDrift: c.onDrift,
    lockEdits: c.lockEdits,
    useDrawioMacro: c.useDrawioMacro,
    backstageUrl: c.backstageUrl,
    diagramMacros: c.diagramMacros,
    concurrency: c.concurrency,
  };
}
