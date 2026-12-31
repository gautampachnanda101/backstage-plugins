import pLimit from 'p-limit';
import { parseEntityRef, stringifyEntityRef } from '@backstage/catalog-model';
import {
  DecisionKind,
  DecisionRecordEntity,
  LifecycleRegistry,
  ParsedRecord,
  REPO_CONFIG_PATHS,
  RecordWarning,
  RepoConfig,
  RepoScope,
  RulesConfig,
  TemplateRegistry,
  decisionEntityName,
  parseRecord,
  parseRepoConfig,
  resolveScopes,
} from '@gpachnanda/plugin-decision-records-common';
import {
  AppDefaults,
  OrgRule,
  OrgUnit,
  RepoActivity,
  RepoRef,
  ResolvedSettings,
  ScmProvider,
  matchScope,
  repoKey,
  resolveSettings,
  sha256Hex,
  failureCause,
} from '@gpachnanda/plugin-decision-records-node';
import type { RepoFiles } from '../files/types';
import { summarizeActivity } from './activitySummary';
import { mapOrg } from './orgMapping';
import type { ParseCache } from './parseCache';
import { DEFAULT_STUBS, StubsConfig, isRedirectStub } from './stubs';
import { buildEntity } from './toEntity';
import { byCodeUnit } from './byCodeUnit';

/** Everything a scan needs; all I/O goes through these interfaces. @public */
export interface ScanDeps {
  provider: ScmProvider;
  files: RepoFiles;
  templates: TemplateRegistry;
  lifecycles: LifecycleRegistry;
  /** the configured checks and record types; see `resolveRules` */
  policy?: RulesConfig;
  /** which short files are redirect stubs; skipped when unset means the defaults (CAT-SCAN-11) */
  stubs?: StubsConfig;
  app: AppDefaults;
  units: OrgUnit[];
  rules: OrgRule[];
  /** repo config from app-config; used when the repo has no valid config file of its own */
  inlineConfig?: RepoConfig;
  namespace: string;
  repoSlug: string;
  cache: ParseCache;
  logger: { warn(message: string): void };
}

/** One record found in a repo. @public */
export interface ScannedRecord {
  entity: DecisionRecordEntity;
  filePath: string;
  frontmatterId?: string;
  canonical?: string;
}

/** @public */
export type ScanOutcome =
  | { skipped: true; headSha: string }
  | {
      skipped: false;
      headSha: string;
      records: ScannedRecord[];
      repoWarnings: string[];
      fileErrors: number;
      /** files left out because they only point somewhere else (CAT-SCAN-11) */
      stubsSkipped: number;
    };

interface Pending {
  filePath: string;
  scope: RepoScope;
  parsed: ParsedRecord;
  settings: ResolvedSettings;
  name: string;
  ownerRef: string;
  orgRef?: string;
  contentHash: string;
  warnings: RecordWarning[];
  links: {
    supersedes: string[];
    supersededBy: string[];
    relatesTo: string[];
    decisionFor: string[];
    implementsRfc?: string;
  };
}

const FILE_CONCURRENCY = 8;
const GLOB = /[*?[\]{}]/;
const NAME_PART = /^[A-Za-z0-9]([-_.]?[A-Za-z0-9])*$/;
const SHORTHAND = /^(ADR|RFC)[-\s]?(\d+)$/i;

function baseDir(path: string): string {
  const segs = path.split('/').filter(Boolean);
  const glob = segs.findIndex(s => GLOB.test(s));
  return (glob < 0 ? segs : segs.slice(0, glob)).join('/');
}

function normalizeRef(
  value: string | undefined,
  defaultKind: 'group' | 'user',
): string | undefined {
  if (!value) return undefined;
  try {
    const ref = parseEntityRef(value, {
      defaultKind,
      defaultNamespace: 'default',
    });
    if (
      !NAME_PART.test(ref.name) ||
      ref.name.length > 63 ||
      !NAME_PART.test(ref.namespace)
    )
      return undefined;
    return stringifyEntityRef(ref);
  } catch {
    return undefined;
  }
}

const fileStem = (path: string) =>
  (path.split('/').pop() as string).replace(/\.md$/i, '');
const refOf = (p: Pending, namespace: string) =>
  `${p.parsed.kind.toLowerCase()}:${namespace}/${p.name}`;

async function loadConfig(
  repo: RepoRef,
  deps: ScanDeps,
): Promise<{ config?: RepoConfig; repoWarnings: string[] }> {
  const repoWarnings: string[] = [];
  for (const path of REPO_CONFIG_PATHS) {
    const text = await deps.files.readText(repo, path);
    if (text === undefined) continue;
    const parsed = parseRepoConfig(text);
    if (parsed.config) return { config: parsed.config, repoWarnings };
    repoWarnings.push(`${path}: ${parsed.errors.join('; ')}`);
    break;
  }
  return { config: deps.inlineConfig, repoWarnings };
}

/**
 * Scans one repository into entities (SPEC-03 §4). Skips unchanged repositories by head SHA, isolates
 * per-file failures, resolves links between the repository's own records, and attaches git activity.
 * @public
 */
export async function scanRepo(
  repo: RepoRef,
  deps: ScanDeps,
  opts: { previousHeadSha?: string; force?: boolean } = {},
): Promise<ScanOutcome> {
  const headSha = await deps.provider.getHeadSha(repo);
  if (!opts.force && opts.previousHeadSha === headSha) {
    return { skipped: true, headSha };
  }
  const { config, repoWarnings } = await loadConfig(repo, deps);
  const ref = deps.files.ref(repo);

  const dirs = [...new Set(resolveScopes(config).map(s => baseDir(s.path)))];
  const listed = await Promise.all(
    dirs.map(d => deps.files.listMarkdown(repo, d)),
  );
  const filePaths = [...new Set(listed.flat())].sort(byCodeUnit);

  let metaPromise: ReturnType<ScmProvider['getRepoMetadata']> | undefined;
  const metadata = () => (metaPromise ??= deps.provider.getRepoMetadata(repo));
  const limit = pLimit(FILE_CONCURRENCY);
  let fileErrors = 0;
  let stubsSkipped = 0;
  const stubs = deps.stubs ?? DEFAULT_STUBS;

  const processFile = async (
    filePath: string,
  ): Promise<Pending | undefined> => {
    const match = matchScope(config, filePath);
    if (!match) return undefined;
    const { scope } = match;
    try {
      const text = await deps.files.readText(repo, filePath);
      if (text === undefined) throw new Error('file disappeared');
      if (isRedirectStub(text, stubs)) {
        stubsSkipped++;
        deps.logger.warn(
          `Skipping ${repoKey(
            repo,
          )}:${filePath}: it only points to another place (redirect stub)`,
        );
        return undefined;
      }
      const contentHash = sha256Hex(text);
      const kind: DecisionKind = scope.kind;
      const parse = (
        lifecycleId: string,
        template: string | undefined,
        lifecycle: ResolvedSettings['lifecycle'],
      ) => {
        const key = [
          filePath,
          contentHash,
          kind,
          lifecycleId,
          template ?? '',
          scope.numbering,
        ].join('|');
        const cached = deps.cache.get(key);
        if (cached) return cached;
        const fresh = parseRecord({
          content: text,
          path: filePath,
          kind,
          lifecycle,
          templateHint: template,
          numbering: scope.numbering,
          registry: deps.templates,
          policy: deps.policy,
        });
        deps.cache.set(key, fresh);
        return fresh;
      };
      const base = {
        kind,
        app: deps.app,
        lifecycles: deps.lifecycles,
        templates: deps.templates,
        repo: config,
        scope,
      };
      // A template chosen by the scope or the org unit is a hint. The app default is not: it names the template for a
      // record that detection cannot place, and a record of another layout is scored against its own template, not
      // this one (COM-PARSE-12).
      const hint = (r: ResolvedSettings) =>
        r.sources.template === 'app' ? undefined : r.template;
      const first = resolveSettings(base);
      let parsed = parse(first.lifecycle.id, hint(first), first.lifecycle);
      // the template that the text turned out to be gives the lifecycle that reads its status (NODE-SET-11)
      const found = { frontmatter: parsed, detectedTemplate: parsed.template };
      let settings = resolveSettings({ ...base, ...found });

      const ruleUnit = await mapOrg(deps.rules, { repo, filePath, metadata });
      const orgRef =
        normalizeRef(settings.org, 'group') ??
        (ruleUnit ? `group:default/${ruleUnit}` : undefined);
      const unit = deps.units.find(u => `group:default/${u.id}` === orgRef);
      if (unit?.settings) {
        settings = resolveSettings({
          ...base,
          ...found,
          org: unit.settings,
        });
      }
      if (settings.lifecycle.id !== first.lifecycle.id) {
        parsed = parse(
          settings.lifecycle.id,
          hint(settings),
          settings.lifecycle,
        );
      }

      const warnings: RecordWarning[] = [];
      const ownerRef = normalizeRef(settings.owner, 'group');
      if (!ownerRef) {
        warnings.push({
          code: 'BROKEN_LINK',
          message: settings.owner
            ? `owner "${settings.owner}" is not a valid entity reference`
            : 'no owner defined for this record',
        });
      }
      const name = decisionEntityName({
        repoSlug: deps.repoSlug,
        scopeId: settings.scopeId,
        kind,
        number: parsed.number,
        fileStem: fileStem(filePath),
        id: parsed.id,
        hash: sha256Hex,
      });
      return {
        filePath,
        scope,
        parsed,
        settings,
        name,
        ownerRef: ownerRef ?? 'group:default/unknown',
        orgRef,
        contentHash,
        warnings,
        links: {
          supersedes: [...parsed.links.supersedes],
          supersededBy: [...parsed.links.supersededBy],
          relatesTo: [...parsed.links.relatesTo],
          decisionFor: [
            ...settings.decisionFor,
            ...parsed.links.decisionFor.filter(
              x => !settings.decisionFor.includes(x),
            ),
          ],
          implementsRfc: parsed.links.implementsRfc,
        },
      };
    } catch (e) {
      fileErrors++;
      deps.logger.warn(
        `Skipping ${repoKey(repo)}:${filePath}: ${failureCause(e)}`,
      );
      return undefined;
    }
  };

  const pending = (
    await Promise.all(filePaths.map(f => limit(() => processFile(f))))
  ).filter((p): p is Pending => !!p);

  // unique names inside the repo
  const seen = new Map<string, Pending[]>();
  for (const p of pending) seen.set(p.name, [...(seen.get(p.name) ?? []), p]);
  for (const group of seen.values()) {
    if (group.length < 2) continue;
    group.forEach((p, i) => {
      p.warnings.push({
        code: 'DUPLICATE_NUMBER',
        message: `${group.length} records share the name "${group[0].name}"`,
      });
      if (i > 0)
        p.name = `${p.name.slice(0, 54).replace(/-+$/, '')}-${sha256Hex(
          p.filePath,
        ).slice(0, 8)}`;
    });
  }

  // resolve links between this repo's own records
  const byPath = new Map(
    pending.map(p => [p.filePath, refOf(p, deps.namespace)]),
  );
  const byScopeNumber = new Map<string, string>();
  const byNumber = new Map<string, string[]>();
  for (const p of pending) {
    if (p.parsed.number === undefined) continue;
    const key = `${p.parsed.kind}|${p.parsed.number}`;
    byScopeNumber.set(`${p.settings.scopeId}|${key}`, refOf(p, deps.namespace));
    byNumber.set(key, [...(byNumber.get(key) ?? []), refOf(p, deps.namespace)]);
  }
  const resolve = (
    raw: string,
    p: Pending,
    allowRecords: boolean,
  ): string | undefined => {
    const short = SHORTHAND.exec(raw);
    if (raw.startsWith('path:') || short) {
      if (!allowRecords) return undefined;
      if (!short) return byPath.get(raw.slice(5));
      const key = `${short[1].toUpperCase()}|${parseInt(short[2], 10)}`;
      const same = byScopeNumber.get(`${p.settings.scopeId}|${key}`);
      if (same) return same;
      const others = byNumber.get(key) ?? [];
      return others.length === 1 ? others[0] : undefined;
    }
    return raw;
  };
  const resolveAll = (
    list: string[],
    p: Pending,
    allowRecords = true,
  ): string[] => {
    const out: string[] = [];
    for (const raw of list) {
      const r = resolve(raw, p, allowRecords);
      if (r === undefined)
        p.warnings.push({
          code: 'BROKEN_LINK',
          message: `unresolved reference "${raw}"`,
        });
      else if (!out.includes(r)) out.push(r);
    }
    return out;
  };
  const byRef = new Map(pending.map(p => [refOf(p, deps.namespace), p]));
  for (const p of pending) {
    p.links.supersedes = resolveAll(p.links.supersedes, p);
    p.links.supersededBy = resolveAll(p.links.supersededBy, p);
    p.links.relatesTo = resolveAll(p.links.relatesTo, p);
    p.links.decisionFor = resolveAll(p.links.decisionFor, p, false);
    if (p.links.implementsRfc)
      p.links.implementsRfc = resolveAll([p.links.implementsRfc], p)[0];
  }
  for (const p of pending) {
    const me = refOf(p, deps.namespace);
    for (const target of p.links.supersedes) {
      const t = byRef.get(target);
      if (t && !t.links.supersededBy.includes(me))
        t.links.supersededBy.push(me);
    }
    for (const target of p.links.supersededBy) {
      const t = byRef.get(target);
      if (t && !t.links.supersedes.includes(me)) t.links.supersedes.push(me);
    }
  }

  // git activity (best effort)
  let activity: RepoActivity | undefined;
  try {
    activity = await deps.provider.getActivity(
      repo,
      pending.map(p => p.filePath),
      undefined,
    );
  } catch (e) {
    deps.logger.warn(
      `Git activity unavailable for ${repoKey(repo)}: ${failureCause(e)}`,
    );
  }

  // repositories listed by URL carry no visibility, so the provider is asked; an unanswered question means private
  const seenBy = {
    ...repo,
    visibility:
      repo.visibility ??
      (await deps.provider.getVisibility(repo).catch(() => 'private' as const)),
  };

  // one record that cannot be built is left out; the rest of the repository still arrives (CAT-SCAN-12)
  const records: ScannedRecord[] = pending.flatMap(p => {
    try {
      return [
        {
          filePath: p.filePath,
          frontmatterId: p.parsed.id,
          canonical: p.parsed.canonical,
          entity: buildEntity({
            parsed: p.parsed,
            settings: p.settings,
            repo: seenBy,
            ref,
            filePath: p.filePath,
            name: p.name,
            namespace: deps.namespace,
            ownerRef: p.ownerRef,
            orgRef: p.orgRef,
            publish: config?.publish?.confluence,
            contentHash: p.contentHash,
            links: p.links,
            extraWarnings: p.warnings,
            activity: activity
              ? summarizeActivity(activity, p.filePath)
              : undefined,
          }),
        },
      ];
    } catch (e) {
      fileErrors++;
      deps.logger.warn(
        `Skipping ${repoKey(repo)}:${p.filePath}: ${failureCause(e)}`,
      );
      return [];
    }
  });
  return {
    skipped: false,
    headSha,
    records,
    repoWarnings,
    fileErrors,
    stubsSkipped,
  };
}
