import { minimatch } from 'minimatch';
import type { ScmIntegrationRegistry } from '@backstage/integration';
import {
  RepoConfig,
  dirname,
  resolveRelativePath,
} from '@gpachnanda/plugin-decision-records-common';
import {
  RepoRef,
  ScmProvider,
  parseRepoUrl,
  repoKey,
} from '@gpachnanda/plugin-decision-records-node';
import type { ModuleConfig } from '../config';
import type { DiscoveredRepo } from '../provider/DecisionRecordEntityProvider';

/** What discovery needs to know about a catalog entity that points at a repository. @public */
export interface CatalogRepoSource {
  /** the entity itself, such as `component:default/pay`: what an `adr-location` makes its records decisions for */
  entityRef?: string;
  /** `backstage.io/source-location` */
  sourceLocation?: string;
  /** legacy `backstage.io/adr-location` (the existing plugin-adr annotation) */
  adrLocation?: string;
}

/** Inputs of {@link discoverRepos}. @public */
export interface DiscoverInput {
  config: Pick<ModuleConfig, 'repos' | 'exclude' | 'targets'>;
  integrations: ScmIntegrationRegistry;
  providers: ScmProvider[];
  catalogSources: () => Promise<CatalogRepoSource[]>;
  logger: { debug(message: string): void; warn(message: string): void };
}

const stripUrlPrefix = (s: string) => s.replace(/^url:/, '');
const TREE_OR_BLOB = /\/(?:-\/)?(blob|tree)\/([^/]+)\/?(.*)$/;

/** Path inside the repository that a browse URL points at, and whether it names a file. */
function locate(url: string): { ref?: string; path: string; isFile: boolean } {
  const m = TREE_OR_BLOB.exec(new URL(url).pathname);
  if (!m) return { path: '', isFile: false };
  return {
    ref: m[2],
    path: decodeURIComponent(m[3]).replace(/\/+$/, ''),
    isFile: m[1] === 'blob',
  };
}

function legacyScope(source: CatalogRepoSource): RepoConfig | undefined {
  const adr = source.adrLocation!; // the caller checks it is present
  const home = locate(stripUrlPrefix(source.sourceLocation!));
  const dir = home.isFile ? dirname(home.path) : home.path;
  const path = /^https?:\/\//.test(adr)
    ? locate(adr).path
    : resolveRelativePath(dir, adr);
  return path === undefined
    ? undefined
    : {
        version: 1,
        records: [
          {
            kind: 'ADR',
            path,
            numbering: 'sequential',
            numberingScope: 'scope',
            ...(source.entityRef ? { decisionFor: [source.entityRef] } : {}),
          },
        ],
      };
}

/**
 * What discovery found. `complete` is false when a listing failed: the repositories of that
 * listing are then missing from `repos`, not gone (CAT-DISC-7).
 * @public
 */
export interface DiscoveryResult {
  repos: DiscoveredRepo[];
  complete: boolean;
}

/**
 * Finds every repository to scan, once, from explicit config, catalog entities (including the legacy
 * `adr-location` annotation) and organisation-wide targets (SPEC-03 §2).
 * @public
 */
export async function discoverRepos(
  input: DiscoverInput,
): Promise<DiscoveryResult> {
  const { config, integrations, providers, logger } = input;
  const found = new Map<string, DiscoveredRepo>();
  let complete = true;
  const add = (d: DiscoveredRepo) => {
    const key = repoKey(d.repo);
    if (config.exclude.some(p => minimatch(key, p)) || found.has(key)) return;
    found.set(key, d);
  };
  const fromUrl = (
    url: string,
    extra: Partial<RepoRef>,
  ): RepoRef | undefined => {
    const repo = parseRepoUrl(url, integrations);
    if (!repo)
      logger.debug(
        `Skipping ${url}: no supported SCM integration for this host`,
      );
    return repo && { ...repo, ...extra };
  };

  for (const entry of config.repos) {
    const repo = fromUrl(
      entry.url,
      entry.ref ? { defaultBranch: entry.ref } : {},
    );
    if (repo)
      add({ repo, ...(entry.config ? { inlineConfig: entry.config } : {}) });
  }

  for (const source of await input.catalogSources()) {
    if (!source.sourceLocation) continue;
    const url = stripUrlPrefix(source.sourceLocation);
    const ref = locate(url).ref;
    const repo = fromUrl(url, ref ? { defaultBranch: ref } : {});
    if (!repo) continue;
    const inlineConfig = source.adrLocation ? legacyScope(source) : undefined;
    add({ repo, ...(inlineConfig ? { inlineConfig } : {}) });
  }

  for (const target of config.targets) {
    const provider = providers.find(p => p.supports(target.host));
    if (!provider) {
      logger.warn(
        `No SCM provider supports host "${target.host}"; skipping its discovery target`,
      );
      continue;
    }
    try {
      for await (const repo of provider.listRepositories(target)) add({ repo });
    } catch (e) {
      complete = false;
      logger.warn(
        `Discovery on ${target.host} failed: ${
          (e as Error).message
        }; keeping what was found there before`,
      );
    }
  }
  return { repos: [...found.values()], complete };
}
