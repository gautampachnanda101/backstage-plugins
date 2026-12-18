import {
  pageNotes,
  type PageNotes,
  type TextOverrides,
} from '../metrics/texts';
import type { TableSettings } from '../tables';
import type {
  BackstageCredentials,
  HttpAuthService,
  PermissionsService,
} from '@backstage/backend-plugin-api';
import { InputError, NotAllowedError, NotFoundError } from '@backstage/errors';
import {
  AuthorizeResult,
  BasicPermission,
} from '@backstage/plugin-permission-common';
import {
  FindingCatalogue,
  LifecycleRegistry,
  TemplateRegistry,
  decisionMetricsReadPermission,
  decisionOrgManagePermission,
  decisionRecordCreatePermission,
  parseHostUsages,
  parseRecord,
  renderSkeleton,
} from '@gpachnanda/plugin-decision-records-common';
import type { OrgUnit } from '@gpachnanda/plugin-decision-records-node';
import express from 'express';
import { z } from 'zod';
import Router from 'express-promise-router';
import { HealthWeights, describeScoring } from '../metrics/computeHealth';
import { ActionCatalogue } from '../metrics/actions';
import { ComplianceConfig, complianceReport } from '../metrics/compliance';
import { ALL_UNITS } from '../metrics/computeMetrics';
import {
  ATTENTION_KINDS,
  ATTENTION_RANKS,
  AttentionConfig,
  attentionRows,
} from '../metrics/attention';
import { ImpactConfig, impactRows } from '../metrics/impact';
import { linkRows, neighbours } from '../metrics/links';
import { SlaConfig, slaReport } from '../metrics/sla';
import {
  contributors,
  engagementRows,
  paginate,
  recordEngagement,
} from '../metrics/engagement';
import { findRepository, repositoryRows } from '../metrics/repositories';
import type { AuthoringService } from '../services/AuthoringService';
import type { MetricsService } from '../services/MetricsService';
import type { OrgRuleService } from '../services/OrgRuleService';
import type { SavedSearchService } from '../services/SavedSearchService';
import type { RecordBodyService } from '../services/RecordBodyService';
import type { ScmUsageStore } from '../services/scmUsage';
import type { CatalogVisibility } from '../services/CatalogVisibility';

export interface RouterOptions {
  httpAuth: HttpAuthService;
  permissions: PermissionsService;
  userRef: (credentials: BackstageCredentials) => Promise<string>;
  /** which records and components the caller may see; the metrics list only those (BE-VIS-1) */
  visibility: Pick<CatalogVisibility, 'visible'>;
  /** The org tree, read from the org-units plugin; empty when that plugin is not installed. */
  units: () => Promise<OrgUnit[]>;
  rules: Pick<OrgRuleService, 'list' | 'add' | 'remove'>;
  /** a reader's saved searches (SRCH-FE-4) */
  savedSearches: Pick<SavedSearchService, 'list' | 'save' | 'remove'>;
  metrics: Pick<MetricsService, 'get' | 'input' | 'repositories'>;
  bodies: Pick<RecordBodyService, 'get'>;
  lifecycles: LifecycleRegistry;
  templates: TemplateRegistry;
  authoring: Pick<AuthoringService, 'openPr' | 'capability'>;
  findings: Pick<FindingCatalogue, 'all' | 'fallback'>;
  /** Where git data comes from: 'demo' reads local checkouts and fixture files, 'scm' reads the configured SCM. */
  dataSource: 'demo' | 'scm' | 'mixed';
  /** The latest source control API usage the catalog module sent. */
  usage: Pick<ScmUsageStore, 'get' | 'set'>;
  /** The health weights and stale limit in force, so the interface can explain the score. */
  scoring: { weights: HealthWeights; staleProposalDays?: number };
  /** configured wording of the health checks, which the attention reasons keep (MET-ATT-2) */
  healthTexts?: TextOverrides;
  /** configured wording of the Quality page paragraphs (MET-TXT-3) */
  pageNotes?: PageNotes;
  /** `decisionRecords.tables` (MET-TBL-1) */
  tables?: TableSettings;
  /** `decisionRecords.privacy.showLogins`: whether the engagement views may name people by their GitHub login (ADR026). */
  showLogins: boolean;
  /** review SLAs, template compliance and the calls to action, from `decisionRecords.metrics` (MET-SLA-1, MET-CMP-1, MET-CMP-3) */
  sla: SlaConfig;
  compliance: ComplianceConfig;
  impact: ImpactConfig;
  /** `decisionRecords.metrics.attention`: how the "fix these first" lists are ranked (MET-ATT-1) */
  attention: AttentionConfig;
  actions: ActionCatalogue;
  now: () => Date;
}

const text = z.string().trim().min(1).max(300);
const authoringSchema = z.object({
  kind: z.enum(['ADR', 'RFC']),
  templateId: text,
  target: z.enum(['central', 'component', 'both']),
  componentRef: text.optional(),
  centralRepo: text.optional(),
  scopeId: text.optional(),
  title: text,
  status: text.optional(),
  owner: text.optional(),
  decisionFor: z.array(text).max(50).optional(),
  crypto: z.array(text).max(20).optional(),
  implementsRfc: text.optional(),
  tags: z.array(text).max(30).optional(),
  sections: z.record(z.string().max(100_000)),
});

/** A unit of the snapshot, by its own key: `constructor` and `__proto__` are not units. */
const hasUnit = (units: object, unit: string) => Object.hasOwn(units, unit);

const MAX_PAGE = 100;

/** The ref the metrics give a record: kind, the default namespace and name, in lower case. */
const recordRef = (r: { kind: string; metadata: { name: string } }) =>
  `${r.kind.toLowerCase()}:default/${r.metadata.name}`;

/**
 * The user's own GitHub token, when the request carries one (BE-AUTH-11). It is used for that request only: it is
 * never logged, stored or returned, and a malformed one is refused without being quoted.
 */
function userToken(req: { header(name: string): string | undefined }) {
  const v = req.header('x-github-token');
  if (v === undefined) return undefined;
  if (!/^[A-Za-z0-9_.-]{8,300}$/.test(v))
    throw new InputError('The X-GitHub-Token header is not a GitHub token');
  return v;
}

function kindParam(v: unknown): 'ADR' | 'RFC' | undefined {
  if (v === undefined) return undefined;
  if (v === 'ADR' || v === 'RFC') return v;
  throw new InputError('kind must be ADR or RFC');
}

export function createRouter(o: RouterOptions): express.Router {
  const router = Router();
  router.use(express.json({ limit: '100kb' }));

  const user = async (req: express.Request) =>
    o.httpAuth.credentials(req, { allow: ['user', 'service'] });
  const authorize = async (
    req: express.Request,
    permission: BasicPermission,
  ) => {
    const credentials = await user(req);
    const [decision] = await o.permissions.authorize([{ permission }], {
      credentials,
    });
    if (decision.result !== AuthorizeResult.ALLOW)
      throw new NotAllowedError(`Missing permission ${permission.name}`);
    return credentials;
  };

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  router.get('/lifecycles', async (req, res) => {
    await user(req);
    res.json({ items: o.lifecycles.list(kindParam(req.query.kind)) });
  });

  router.get('/about', async (req, res) => {
    await user(req);
    res.json({
      dataSource: o.dataSource,
      showLogins: o.showLogins,
      tables: o.tables ?? {},
      pageNotes: pageNotes(o.pageNotes ?? {}, {
        minCompleteness: o.compliance.minCompleteness,
      }),
    });
  });

  router.get('/scm-usage', async (req, res) => {
    await user(req);
    res.json(o.usage.get());
  });

  // Service-only: the catalog module reports how much the source control hosts were asked (BE-USAGE-1).
  router.post('/internal/scm-usage', async (req, res) => {
    await o.httpAuth.credentials(req, { allow: ['service'] });
    let hosts;
    try {
      hosts = parseHostUsages(req.body);
    } catch {
      throw new InputError('The API usage is not valid');
    }
    o.usage.set(hosts);
    res.status(204).end();
  });

  router.get('/findings', async (req, res) => {
    await user(req);
    res.json({ items: o.findings.all(), fallback: o.findings.fallback() });
  });

  router.get('/templates', async (req, res) => {
    await user(req);
    const kind = kindParam(req.query.kind);
    res.json({
      items: o.templates.list(kind ? { kind } : undefined).slice(0, 200),
    });
  });

  router.get('/templates/:id/render', async (req, res) => {
    await user(req);
    const template = o.templates.get(req.params.id);
    if (!template)
      throw new NotFoundError(`Template "${req.params.id}" not found`);
    const q = (k: string) =>
      typeof req.query[k] === 'string' ? (req.query[k] as string) : '';
    const markdown = renderSkeleton(template, {
      title: q('title'),
      owner: q('owner'),
      status: q('status'),
      date: new Date().toISOString().slice(0, 10),
    });
    res.json({ markdown });
  });

  // Whether this caller can propose for a component, so a screen can switch its button off and say why (BE-AUTH-11).
  router.get('/authoring/capability', async (req, res) => {
    const credentials = await user(req);
    const [decision] = await o.permissions.authorize(
      [{ permission: decisionRecordCreatePermission }],
      { credentials },
    );
    if (decision.result !== AuthorizeResult.ALLOW) {
      res.json({ canPropose: false, reason: 'no-permission' });
      return;
    }
    const componentRef = req.query.componentRef;
    res.json(
      await o.authoring.capability(
        typeof componentRef === 'string' && componentRef
          ? { componentRef }
          : {},
        userToken(req),
      ),
    );
  });

  // Proposes a record by opening a pull request. Nothing is written to a default branch (ADR004).
  router.post('/records/pr', async (req, res) => {
    const credentials = await authorize(req, decisionRecordCreatePermission);
    const parsed = authoringSchema.safeParse(req.body);
    if (!parsed.success)
      throw new InputError(
        parsed.error.issues
          .map(i => `${i.path.join('.') || 'body'}: ${i.message}`)
          .join('; '),
      );
    res.status(201).json(
      await o.authoring.openPr(parsed.data, await o.userRef(credentials), {
        userToken: userToken(req),
      }),
    );
  });

  router.get('/records/:kind/:namespace/:name/body', async (req, res) => {
    const credentials = await user(req);
    res.json(
      await o.bodies.get(
        credentials,
        req.params.kind,
        req.params.namespace,
        req.params.name,
      ),
    );
  });

  // Health of many records in one call, for the search collator (SRCH-COL-3). Declared before the
  // `:kind/...` routes so that `metadata` is never read as a kind.
  router.get('/records/metadata', async (req, res) => {
    const credentials = await authorize(req, decisionMetricsReadPermission);
    const list = (v: unknown) =>
      String(v ?? '')
        .split(',')
        .map(r => r.trim().toLowerCase())
        .filter(Boolean);
    const refs = list(req.query.refs);
    if (!refs.length) throw new InputError('refs is required');
    if (refs.length > MAX_PAGE)
      throw new InputError(`refs may hold at most ${MAX_PAGE} records`);
    const withText = new Set(list(req.query.text).slice(0, MAX_PAGE));
    const seen = await o.visibility.visible(credentials, refs);
    const wanted = new Set(refs.filter(r => seen.has(r)));
    const health = (await o.metrics.get()).records.filter(r =>
      wanted.has(r.ref),
    );
    const entities = new Map(
      (await o.metrics.input()).records.map(r => [
        `${r.kind.toLowerCase()}:default/${r.metadata.name}`,
        r,
      ]),
    );
    const items = await Promise.all(
      health.map(async r => {
        const entity = entities.get(r.ref);
        if (!withText.has(r.ref) || !entity)
          return { ref: r.ref, health: r.health.score };
        // a record whose file cannot be read now is indexed without its text, and asked for again next run
        const body = await o.bodies
          .get(credentials, entity.kind, 'default', entity.metadata.name)
          .catch(() => undefined);
        if (!body) return { ref: r.ref, health: r.health.score };
        const parsed = parseRecord({
          content: body.markdown,
          path: `${entity.metadata.name}.md`,
          kind: entity.kind,
          lifecycle:
            o.lifecycles.get(entity.spec.lifecycle) ??
            o.lifecycles.defaultFor(entity.kind),
          registry: o.templates,
        });
        return {
          ref: r.ref,
          health: r.health.score,
          bodyText: parsed.bodyText,
        };
      }),
    );
    res.json({ items });
  });

  router.get('/records/:kind/:namespace/:name/health', async (req, res) => {
    const credentials = await authorize(req, decisionMetricsReadPermission);
    const ref =
      `${req.params.kind}:${req.params.namespace}/${req.params.name}`.toLowerCase();
    const seen = await o.visibility.visible(credentials, [ref]);
    const found = seen.has(ref)
      ? (await o.metrics.get()).records.find(r => r.ref === ref)
      : undefined;
    if (!found) throw new NotFoundError(`No health data for ${ref}`);
    res.json(found.health);
  });

  // Org units. Reads need a signed-in user; writes need org.manage.
  // The org tree is read-only here; it is edited in the org-units plugin.
  router.get('/org-units', async (req, res) => {
    await user(req);
    res.json({ items: await o.units() });
  });
  router.get('/org-units/:id/rules', async (req, res) => {
    await user(req);
    res.json({ items: await o.rules.list(req.params.id) });
  });
  router.post('/org-units/:id/rules', async (req, res) => {
    await authorize(req, decisionOrgManagePermission);
    res.status(201).json(await o.rules.add(req.params.id, req.body));
  });
  router.delete('/org-units/:id/rules/:ruleId', async (req, res) => {
    await authorize(req, decisionOrgManagePermission);
    await o.rules.remove(req.params.id, req.params.ruleId);
    res.status(204).end();
  });

  // Saved searches belong to the signed-in reader; the shared ones of others can be read, not changed.
  const savedSchema = z.object({
    name: z.string(),
    query: z.record(z.unknown()),
    shared: z.boolean().default(false),
  });
  router.get('/saved-searches', async (req, res) => {
    const owner = await o.userRef(await user(req));
    const limit = Number(req.query.limit);
    res.json({
      items: await o.savedSearches.list(
        owner,
        Number.isInteger(limit) && limit >= 1
          ? Math.min(limit, MAX_PAGE)
          : MAX_PAGE,
      ),
    });
  });
  router.post('/saved-searches', async (req, res) => {
    const owner = await o.userRef(await user(req));
    const parsed = savedSchema.safeParse(req.body);
    if (!parsed.success)
      throw new InputError(
        parsed.error.issues
          .map(i => `${i.path.join('.') || 'body'}: ${i.message}`)
          .join('; '),
      );
    res.status(201).json(await o.savedSearches.save(owner, parsed.data));
  });
  router.delete('/saved-searches/:id', async (req, res) => {
    const owner = await o.userRef(await user(req));
    await o.savedSearches.remove(owner, req.params.id);
    res.status(204).end();
  });

  // Service-only endpoint the catalog module reads (ADR020).
  router.get('/internal/org-rules', async (req, res) => {
    await o.httpAuth.credentials(req, { allow: ['service'] });
    res.json({ items: await o.rules.list() });
  });

  // Metrics are read from a cached computation, never scanned per request.
  const metricsFor = async (req: express.Request) => {
    const credentials = await authorize(req, decisionMetricsReadPermission);
    const unit =
      typeof req.query.unit === 'string' && req.query.unit
        ? req.query.unit
        : ALL_UNITS;
    const metrics = await o.metrics.get();
    if (!hasUnit(metrics.units, unit))
      throw new NotFoundError(`Org unit "${unit}" not found`);
    return { unit, metrics, credentials };
  };
  router.get('/metrics/scoring', async (req, res) => {
    await authorize(req, decisionMetricsReadPermission);
    res.json({
      total: 100,
      items: describeScoring(o.scoring.weights, o.scoring.staleProposalDays),
    });
  });
  router.get('/metrics/dashboard', async (req, res) => {
    const { unit, metrics } = await metricsFor(req);
    res.json({
      unit,
      ...metrics.units[unit],
      children: metrics.adoption.rows[unit] ?? [],
    });
  });
  router.get('/metrics/adoption', async (req, res) => {
    const { unit, metrics } = await metricsFor(req);
    res.json({
      unit,
      kpis: metrics.units[unit].kpis,
      rows: metrics.adoption.rows[unit] ?? [],
      templateMix: metrics.adoption.templateMix,
      lifecycleMix: metrics.adoption.lifecycleMix,
      matrix: metrics.adoption.matrix,
    });
  });
  // Engagement: who took part in the decisions. Answered from the records the catalog already holds (MET-ENG-7).
  const engagementInput = async (req: express.Request) => {
    const credentials = await authorize(req, decisionMetricsReadPermission);
    const input = await o.metrics.input();
    // the figures are computed once for everybody; a caller is shown only what the catalog lets them see (BE-VIS-2)
    const seen = await o.visibility.visible(credentials, [
      ...input.records.map(recordRef),
      ...input.components.map(c => c.ref),
    ]);
    const records = input.records.filter(r => seen.has(recordRef(r)));
    const components = input.components.filter(c => seen.has(c.ref));
    const { users } = input;
    const unit = typeof req.query.unit === 'string' ? req.query.unit : '';
    const inside = unit
      ? new Set([unit, ...descendants(await o.units(), unit)])
      : undefined;
    return {
      inside,
      components,
      ctx: { showLogins: o.showLogins, users },
      records: records.filter(
        r =>
          !inside ||
          (r.spec.org !== undefined &&
            inside.has(r.spec.org.slice(r.spec.org.lastIndexOf('/') + 1))),
      ),
      all: records,
    };
  };
  const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
  router.get('/metrics/engagement', async (req, res) => {
    const { ctx, records } = await engagementInput(req);
    const rows = engagementRows(records, ctx, {
      repo: str(req.query.repo),
      sort: str(req.query.sort),
    });
    res.json(
      paginate(rows, {
        limit: str(req.query.limit),
        cursor: str(req.query.cursor),
      }),
    );
  });
  // Repository facts, read from the repository-insights entities the catalog module wrote (MET-REP-10).
  router.get('/metrics/repositories', async (req, res) => {
    await authorize(req, decisionMetricsReadPermission);
    res.json(
      paginate(repositoryRows(await o.metrics.repositories()), {
        limit: str(req.query.limit),
        cursor: str(req.query.cursor),
      }),
    );
  });
  router.get('/metrics/repositories/:name', async (req, res) => {
    await authorize(req, decisionMetricsReadPermission);
    const found = findRepository(
      await o.metrics.repositories(),
      req.params.name,
      str(req.query.namespace),
    );
    if (!found) {
      throw new NotFoundError(`No repository facts for "${req.params.name}"`);
    }
    res.json(found);
  });
  router.get('/metrics/sla', async (req, res) => {
    const { records } = await engagementInput(req);
    const report = slaReport(records, o.sla, o.actions, o.now(), {
      repo: str(req.query.repo),
      status: str(req.query.status),
    });
    res.json({
      summary: report.summary,
      ...paginate(report.items, {
        limit: str(req.query.limit),
        cursor: str(req.query.cursor),
      }),
    });
  });
  router.get('/metrics/compliance', async (req, res) => {
    const { records } = await engagementInput(req);
    const report = complianceReport(records, o.compliance, o.actions, {
      repo: str(req.query.repo),
      template: str(req.query.template),
    });
    res.json({
      summary: report.summary,
      ...paginate(report.items, {
        limit: str(req.query.limit),
        cursor: str(req.query.cursor),
      }),
    });
  });
  router.get('/metrics/impact', async (req, res) => {
    const { records, all } = await engagementInput(req);
    const kind = kindParam(req.query.kind);
    const wanted = new Set(
      records.map(r => `${r.kind.toLowerCase()}:default/${r.metadata.name}`),
    );
    // every record is scored and ranked against its kind; the unit and kind only narrow what is listed
    const rows = impactRows(all, o.impact, o.sla, o.now()).filter(
      r => wanted.has(r.ref) && (!kind || r.kind === kind),
    );
    res.json(
      paginate(rows, {
        limit: str(req.query.limit),
        cursor: str(req.query.cursor),
      }),
    );
  });
  router.get('/metrics/attention', async (req, res) => {
    const { records, components, inside } = await engagementInput(req);
    const kind = req.query.kind;
    const rank = str(req.query.rank) || o.attention.rank;
    const unit = str(req.query.unit);
    // a unit that does not exist is an error, not an empty list (the same as the other unit endpoints)
    if (unit && !hasUnit((await o.metrics.get()).units, unit))
      throw new NotFoundError(`Org unit "${unit}" not found`);
    if (!ATTENTION_KINDS.some(k => k === kind)) {
      throw new InputError(`kind must be one of ${ATTENTION_KINDS.join(', ')}`);
    }
    if (!ATTENTION_RANKS.some(r => r === rank)) {
      throw new InputError(`rank must be one of ${ATTENTION_RANKS.join(', ')}`);
    }
    const limit = str(req.query.limit) ?? '10';
    if (!/^\d+$/.test(limit) || Number(limit) < 1 || Number(limit) > 50) {
      throw new InputError('limit must be a whole number from 1 to 50');
    }
    const result = attentionRows(
      {
        records,
        repositories: await o.metrics.repositories(),
        components,
      },
      {
        kind: kind as (typeof ATTENTION_KINDS)[number],
        rank: rank as (typeof ATTENTION_RANKS)[number],
        cfg: o.attention,
        weights: o.scoring.weights,
        staleProposalDays: o.scoring.staleProposalDays,
        healthTexts: o.healthTexts,
        now: o.now(),
        // the unit narrows a component by its owner, as it narrows a record by its organisation
        ownerFilter: inside
          ? owner =>
              owner !== undefined &&
              inside.has(owner.slice(owner.lastIndexOf('/') + 1))
          : undefined,
      },
    );
    res.json({
      ...paginate(result.items, { limit, cursor: str(req.query.cursor) }),
      considered: result.considered,
      unranked: result.unranked,
      rank: result.rank,
    });
  });
  router.get('/metrics/links', async (req, res) => {
    const { records } = await engagementInput(req);
    res.json(
      paginate(
        linkRows(records, o.actions, {
          kind: str(req.query.kind),
          flag: str(req.query.flag),
        }),
        { limit: str(req.query.limit), cursor: str(req.query.cursor) },
      ),
    );
  });
  router.get('/records/:kind/:namespace/:name/links', async (req, res) => {
    const { all } = await engagementInput(req);
    const ref =
      `${req.params.kind}:${req.params.namespace}/${req.params.name}`.toLowerCase();
    const found = neighbours(all, ref);
    if (!found) throw new NotFoundError(`No record ${ref}`);
    res.json({ ref, items: found });
  });
  router.get('/metrics/contributors', async (req, res) => {
    const { ctx, records } = await engagementInput(req);
    res.json(
      paginate(contributors(records, ctx, { role: str(req.query.role) }), {
        limit: str(req.query.limit),
        cursor: str(req.query.cursor),
      }),
    );
  });
  router.get('/records/:kind/:namespace/:name/engagement', async (req, res) => {
    const { ctx, all } = await engagementInput(req);
    const ref =
      `${req.params.kind}:${req.params.namespace}/${req.params.name}`.toLowerCase();
    const found = all.find(
      r => `${r.kind}:default/${r.metadata.name}`.toLowerCase() === ref,
    );
    if (!found) throw new NotFoundError(`No record ${ref}`);
    res.json(recordEngagement(found, ctx, true));
  });

  router.get('/metrics/health', async (req, res) => {
    const { unit, metrics, credentials } = await metricsFor(req);
    const seen = await o.visibility.visible(
      credentials,
      metrics.records.map(r => r.ref),
    );
    const limit = Math.min(
      MAX_PAGE,
      Math.max(1, Number(req.query.limit ?? 25) || 25),
    );
    const offset = Math.max(0, Number(req.query.cursor ?? 0) || 0);
    const units = await o.units();
    const inside = new Set([unit, ...descendants(units, unit)]);
    const all = metrics.records
      .filter(r => seen.has(r.ref))
      .filter(r => unit === ALL_UNITS || (r.unit && inside.has(r.unit)))
      .sort(
        (a, b) => a.health.score - b.health.score || a.ref.localeCompare(b.ref),
      );
    const items = all.slice(offset, offset + limit);
    res.json({
      unit,
      total: all.length,
      items,
      nextCursor:
        offset + limit < all.length ? String(offset + limit) : undefined,
    });
  });

  return router;
}

function descendants(units: OrgUnit[], id: string): string[] {
  const out: string[] = [];
  const seen = new Set([id]);
  for (const queue = [id]; queue.length; ) {
    const cur = queue.shift()!;
    for (const u of units) {
      if (u.parentId === cur && !seen.has(u.id)) {
        seen.add(u.id);
        out.push(u.id);
        queue.push(u.id);
      }
    }
  }
  return out;
}
