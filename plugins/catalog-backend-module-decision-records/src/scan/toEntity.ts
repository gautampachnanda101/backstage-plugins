import {
  ADR_KIND,
  ANNOTATION_CONTENT_HASH,
  ANNOTATION_PUBLISH_CONFLUENCE,
  ANNOTATION_REPO,
  ANNOTATION_REPO_VISIBILITY,
  ANNOTATION_SCOPE,
  ANNOTATION_SOURCE_LOCATION,
  ANNOTATION_TEMPLATE,
  DECISION_API_VERSION,
  DecisionRecordEntity,
  LABEL_LOCATION,
  LABEL_STATUS,
  LABEL_STATUS_CATEGORY,
  ParsedRecord,
  RecordActivity,
  RecordWarning,
} from '@gpachnanda/plugin-decision-records-common';
import {
  RepoRef,
  ResolvedSettings,
  fileUrl,
  repoKey,
} from '@gpachnanda/plugin-decision-records-node';

const MAX_TAGS = 30;
const MAX_DESCRIPTION = 300;

/** Makes tags valid for the catalog: `[a-z0-9:+#]+(-[a-z0-9:+#]+)*`, at most 63 characters, 30 tags. @public */
export function sanitizeTags(tags: string[]): string[] {
  const out: string[] = [];
  for (const t of tags) {
    const clean = t
      .toLowerCase()
      .replace(/[^a-z0-9:+#]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 63)
      .replace(/-+$/, '');
    if (clean && !out.includes(clean)) out.push(clean);
  }
  return out.slice(0, MAX_TAGS);
}

/** Input of {@link buildEntity}. @public */
export interface BuildInput {
  parsed: ParsedRecord;
  settings: ResolvedSettings;
  repo: RepoRef;
  ref: string;
  filePath: string;
  name: string;
  namespace: string;
  ownerRef: string;
  orgRef?: string;
  contentHash: string;
  links: {
    supersedes: string[];
    supersededBy: string[];
    relatesTo: string[];
    decisionFor: string[];
    implementsRfc?: string;
  };
  extraWarnings?: RecordWarning[];
  activity?: RecordActivity;
  mirrors?: string[];
  /** what the repository's own config says about publishing to Confluence */
  publish?: Record<string, unknown>;
}

function description(p: ParsedRecord): string | undefined {
  const section = p.sections.find(s => s.level > 1 && s.text)?.text;
  const text = (section ?? p.bodyText).trim().slice(0, MAX_DESCRIPTION);
  return text || undefined;
}

function treeUrl(repo: RepoRef, ref: string, filePath: string): string {
  const dir = filePath.includes('/')
    ? filePath.slice(0, filePath.lastIndexOf('/'))
    : '';
  const url = fileUrl(repo, ref, dir).replace('/blob/', '/tree/');
  return url.endsWith('/') ? url : `${url}/`;
}

/** Builds the catalog entity of one record (SPEC-03 §6). Undefined values are omitted. @public */
export function buildEntity(i: BuildInput): DecisionRecordEntity {
  const { parsed: p, settings: s, repo, ref, filePath } = i;
  const viewUrl = fileUrl(repo, ref, filePath);
  const warnings: RecordWarning[] = [
    ...p.warnings.map(w => ({ code: w.code as string, message: w.message })),
    ...(i.extraWarnings ?? []),
  ];
  const entity = {
    apiVersion: DECISION_API_VERSION,
    kind: p.kind === ADR_KIND ? 'ADR' : 'RFC',
    metadata: {
      name: i.name,
      namespace: i.namespace,
      title: p.title,
      description: description(p),
      tags: sanitizeTags([...s.tags, ...p.tags, ...p.detectedTags]),
      labels: {
        [LABEL_STATUS]: p.status.id,
        [LABEL_STATUS_CATEGORY]: p.status.category,
        [LABEL_LOCATION]: s.location,
      },
      annotations: {
        'backstage.io/managed-by-location': `url:${viewUrl}`,
        'backstage.io/managed-by-origin-location': `url:${viewUrl}`,
        'backstage.io/view-url': viewUrl,
        'backstage.io/edit-url': fileUrl(repo, ref, filePath, 'edit'),
        'backstage.io/source-location': `url:${treeUrl(repo, ref, filePath)}`,
        [ANNOTATION_SOURCE_LOCATION]: `url:${viewUrl}`,
        [ANNOTATION_REPO]: repoKey(repo),
        [ANNOTATION_SCOPE]: s.scopeId,
        [ANNOTATION_TEMPLATE]: p.template,
        [ANNOTATION_CONTENT_HASH]: i.contentHash,
        // unknown counts as private: a private decision must never be published by mistake (CAT-ENT-7)
        [ANNOTATION_REPO_VISIBILITY]: repo.visibility ?? 'private',
        [ANNOTATION_PUBLISH_CONFLUENCE]: i.publish && JSON.stringify(i.publish),
      },
    },
    spec: {
      number: p.number,
      status: p.status.id,
      statusCategory: p.status.category,
      lifecycle: s.lifecycle.id,
      owner: i.ownerRef,
      org: i.orgRef,
      date: p.date,
      reviewBy: p.reviewBy,
      deciders: p.deciders.length ? p.deciders : undefined,
      consulted: p.consulted.length ? p.consulted : undefined,
      informed: p.informed.length ? p.informed : undefined,
      crypto: p.crypto.length ? p.crypto : undefined,
      supersedes: i.links.supersedes.length ? i.links.supersedes : undefined,
      supersededBy: i.links.supersededBy.length
        ? i.links.supersededBy
        : undefined,
      relatesTo: i.links.relatesTo.length ? i.links.relatesTo : undefined,
      decisionFor: i.links.decisionFor.length ? i.links.decisionFor : undefined,
      implementsRfc: i.links.implementsRfc,
      type: p.type,
      template: p.template,
      completeness: p.completeness,
      diagrams: p.diagrams,
      scope: s.scopeId,
      location: s.location,
      mirrors: i.mirrors,
      warnings: warnings.length ? warnings : undefined,
      activity: i.activity,
    },
  };
  return JSON.parse(JSON.stringify(entity)) as DecisionRecordEntity;
}
