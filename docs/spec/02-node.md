---
id: SPEC-02
title: Backend shared library
package: '@gpachnanda/plugin-decision-records-node'
depends_on: [SPEC-00, SPEC-01]
adrs: [ADR004, ADR009, ADR013, ADR014, ADR015, ADR016, ADR018]
milestone: M2
req_prefix: NODE
---

# SPEC-02 · Backend shared library

> **Summary:** This Node-only library is shared by every backend package. It holds the provider interfaces
> (SCM, publisher, renderer), the extension points, the settings resolver, the store service ref, and helpers
> for hashing, redaction and limits. It contains interfaces and pure logic only: no routers and no database code.

## At a glance

|          |                                                                                                                                                                                   |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Package  | `@gpachnanda/plugin-decision-records-node` (`node-library`)                                                                                                                       |
| Owns     | `RepoRef`, `ScmProvider`, `RepoActivity`, `DecisionRecordPublisher`, `DiagramRenderer`, `resolveSettings`, extension points, `decisionRecordsStoreServiceRef`, `redact`, `LIMITS` |
| Used by  | The catalog module, backend, Confluence module and search module                                                                                                                  |
| Must not | Open HTTP listeners, touch the database, or import the backend package                                                                                                            |

```text
src/
  scm/         repoRef.ts, types.ts, ScmProviderRegistry.ts
  activity/    types.ts
  publish/     types.ts
  render/      types.ts
  settings/    types.ts, matchScope.ts, resolveSettings.ts
  store/       types.ts, serviceRef.ts
  extensionPoints.ts
  hashing.ts   redact.ts   limits.ts
  testUtils.ts (exported as ./testUtils)
  index.ts
```

## 1. Repo references

### Interface

```ts
export type ScmType =
  | 'github'
  | 'gitlab'
  | 'bitbucketCloud'
  | 'bitbucketServer'
  | 'azure';
export interface RepoRef {
  scm: ScmType;
  host: string;
  owner: string; // org | group path | workspace | "org/project" (azure)
  name: string;
  defaultBranch?: string;
  visibility?: 'public' | 'internal' | 'private';
}
export function repoKey(r: RepoRef): string; // `${host}/${owner}/${name}`, lower-cased
export function repoSlug(
  r: RepoRef,
  collides?: (slug: string) => boolean,
): string;
export function parseRepoUrl(
  url: string,
  integrations: ScmIntegrationRegistry,
): RepoRef | undefined;
export function fileUrl(
  r: RepoRef,
  ref: string,
  path: string,
  integrations: ScmIntegrationRegistry,
): string;
```

### Rules

- **NODE-REPO-1** MUST make `repoSlug` return `slug(name)`, or `slug(owner + '-' + name)` when `collides` returns true.
- **NODE-REPO-2** MUST make `parseRepoUrl` use `integrations.byUrl()`. It MUST accept `/tree/<ref>/…` and `/blob/<ref>/…` suffixes, GitLab subgroups and Azure `org/project/_git/repo`. It returns `undefined` for unsupported hosts.

### Tests

- [ ] **T-NODE-REPO-1** URLs for all 5 SCM types, plus GitHub Enterprise Server (GHES), plus a 3-level GitLab subgroup, plus Azure (NODE-REPO-2)
- [ ] **T-NODE-REPO-2** slug collision handling (NODE-REPO-1)

## 2. SCM provider interface

### Purpose

The catalog module and the backend talk to SCMs **only** through this interface. Implementations are specified in SPEC-05.

### Interface

```ts
export interface ScmProvider {
  readonly type: ScmType;
  supports(host: string): boolean;
  listRepositories(
    target: DiscoveryTarget,
    signal?: AbortSignal,
  ): AsyncIterable<RepoRef>;
  getHeadSha(repo: RepoRef): Promise<string>;
  getVisibility(repo: RepoRef): Promise<'public' | 'internal' | 'private'>;
  listReadPrincipals?(
    repo: RepoRef,
  ): Promise<{ users: string[]; teams: string[] }>;
  getRepoMetadata(repo: RepoRef): Promise<{
    topics: string[];
    archived: boolean;
    groupPath?: string;
    project?: string;
  }>;
  getActivity(
    repo: RepoRef,
    paths: string[],
    since: string | undefined,
  ): Promise<RepoActivity>;
  openPullRequest(req: OpenPullRequestRequest): Promise<OpenPullRequestResult>;
  verifyWebhook(req: RawWebhookRequest, secrets: string[]): WebhookVerification;
  toRepoEvent(
    payload: unknown,
    headers: Record<string, string>,
  ): RepoEvent | undefined;
}
export type DiscoveryTarget =
  | { kind: 'github-org'; host: string; org: string; topics?: string[] }
  | {
      kind: 'gitlab-group';
      host: string;
      group: string;
      includeSubgroups: boolean;
    }
  | {
      kind: 'bitbucket-workspace';
      host: string;
      workspace: string;
      project?: string;
    }
  | {
      kind: 'azure-project';
      host: string;
      organization: string;
      project: string;
    };
export interface OpenPullRequestRequest {
  repo: RepoRef;
  baseBranch?: string;
  branchName: string; // starts with 'adr/' or 'rfc/'
  title: string;
  body: string;
  commitMessage: string;
  files: { path: string; content: string }[];
  coAuthor?: { name: string; email?: string };
  reviewers?: { users?: string[]; teams?: string[] };
  onBehalfOfToken?: string; // never persisted or logged
}
export interface OpenPullRequestResult {
  url: string;
  number: number;
  branch: string;
}
export interface RawWebhookRequest {
  headers: Record<string, string>;
  rawBody: Buffer;
  remoteAddress?: string;
}
export type WebhookVerification =
  | { ok: true; deliveryId: string }
  | {
      ok: false;
      reason:
        | 'missing-signature'
        | 'bad-signature'
        | 'too-large'
        | 'unsupported';
    };
export interface RepoEvent {
  type: 'push' | 'pull_request' | 'review' | 'comment';
  repo: RepoRef;
  changedPaths?: string[];
  prNumber?: number;
}
export class ScmProviderRegistry {
  register(p: ScmProvider): void;
  forRepo(repo: RepoRef): ScmProvider; // NotFoundError if no provider supports host
  all(): ScmProvider[];
}
```

### Rules

- **NODE-SCM-1** MUST make `openPullRequest` reject any `branchName` that does not start with `adr/` or `rfc/`.
- **NODE-SCM-2** MUST make `openPullRequest` reject more than `LIMITS.prFiles` files, and any file larger than `LIMITS.recordBytes`.
- **NODE-SCM-3** MUST NOT let any provider write to the default branch directly.
- **NODE-SCM-4** MUST make `ScmProviderRegistry.forRepo` throw `NotFoundError` when no provider supports the host.

### Tests

- [ ] **T-NODE-SCM-1** a shared contract suite `scmProviderContract(provider, fakes)`, exported from `./testUtils` and run by every SPEC-05 provider (NODE-SCM-1 … NODE-SCM-3)
- [ ] **T-NODE-SCM-2** registry lookup hit and miss (NODE-SCM-4)

## 3. Git activity types (ADR009)

### Interface

```ts
export interface RepoActivity {
  cursor: string;
  commits: {
    sha: string;
    path: string;
    authorHash: string;
    authorRef?: string;
    date: string;
    additions?: number;
    deletions?: number;
  }[];
  pullRequests: PullRequestActivity[];
  branches: {
    name: string;
    paths: string[];
    lastCommitDate: string;
    aheadBy?: number;
  }[];
}
export interface PullRequestActivity {
  number: number;
  url: string;
  state: 'open' | 'merged' | 'closed';
  title: string;
  paths: string[];
  openedAt: string;
  mergedAt?: string;
  closedAt?: string;
  firstReviewAt?: string;
  authorHash: string;
  authorRef?: string;
  authorLogin?: string;
  reviewers: {
    hash: string;
    login?: string;
    ref?: string;
    approved: boolean;
  }[];
  commenters: {
    hash: string;
    login?: string;
    ref?: string;
    reviewComments: number;
    conversationComments: number;
  }[];
  approvals: number;
  commentCount: number;
  reviewThreads: number;
  resolvedThreads: number;
  participants: number;
}
export function identityHash(salt: string, scm: ScmType, login: string): string; // hex sha256(salt + scm + ':' + login)
```

### Rules

- **NODE-ACT-1** MUST hash every SCM login with `identityHash`, using the salt `decisionRecords.privacy.identitySalt`. The hash is always stored and is the stable key of a person (ADR026).
- **NODE-ACT-2** MUST set `authorRef` only when a catalog User carries the matching login annotation (e.g. `github.com/user-login`).
- **NODE-ACT-3** MUST NOT include emails, comment bodies or diff content in `RepoActivity`.
- **NODE-ACT-4** MUST set the optional `login` of an author, reviewer or commenter only when `decisionRecords.privacy.showLogins` is `true` (default `true`), and MUST leave it unset otherwise (ADR026).
- **NODE-ACT-5** MUST describe the commenters of a pull request as the optional `commenters?: { hash: string; login?: string; ref?: string; reviewComments: number; conversationComments: number }[]`, counted per person from the first 100 review-thread comments and the first 100 conversation comments, leaving out comments whose author GitHub no longer names. The sum of their comments therefore never exceeds `commentCount`, the total that GitHub reports. Activity stored before this field existed has none, until the repository is scanned again.

### Tests

- [ ] **T-NODE-ACT-1** the hash is deterministic and changes with the salt (NODE-ACT-1)
- [ ] **T-NODE-ACT-2** a type-level test: `RepoActivity` has no string field named `body`, `email` or `diff` (NODE-ACT-3)
- [ ] **T-NODE-ACT-3** with `showLogins` false no `login` is set anywhere in the activity; with it true, the author, reviewers and commenters carry their login next to the same hash (NODE-ACT-4)
- [ ] **T-NODE-ACT-4** the commenters of a pull request are counted per person, leave out a deleted account, and never add up to more than its `commentCount`; activity without `commenters` is still valid (NODE-ACT-5)

## 4. Publisher interface (ADR008, ADR015)

### Interface

```ts
export interface PublishableRecord {
  entityRef: string;
  kind: DecisionKind;
  title: string;
  number?: number;
  status: { id: string; label: string; category: StatusCategory };
  orgPath: string[];
  location: 'central' | 'service'; // a shared repository, or one that belongs to a service
  unit?: string; // the name of the owning unit, also when a parent page stands for it in orgPath
  repo: RepoRef;
  sourceUrl: string;
  backstageUrl: string;
  gitSha: string;
  markdown: string; // frontmatter stripped
  diagrams: {
    ref: DiagramRef;
    svg?: Buffer;
    png?: Buffer;
    image?: {
      data: Buffer;
      contentType: 'image/jpeg' | 'image/gif' | 'image/webp';
    };
  }[];
  tags: string[];
  owner?: string;
  deciders: string[];
  date?: string;
  visibility: 'public' | 'internal' | 'private';
  contentHash: string;
}
export interface PublishSettings {
  enabled: boolean;
  mode: 'auto' | 'manual';
  target: Record<string, unknown>;
}
export interface PublishResult {
  status: 'published' | 'skipped-unchanged' | 'refused' | 'failed';
  externalId?: string;
  externalUrl?: string;
  version?: number;
  reason?: string;
}
export interface DecisionRecordPublisher {
  readonly id: string;
  readonly layoutKey?: string; // what decides where a page goes and what it is called
  publish(
    record: PublishableRecord,
    settings: PublishSettings,
    previous?: { externalId: string; contentHash: string; version: number },
  ): Promise<PublishResult>;
  retire?(
    externalId: string,
    reason: 'superseded' | 'deleted',
  ): Promise<PublishResult>;
  testConnection?(): Promise<{ ok: boolean; message: string }>;
}
export function publishContentHash(
  r: Omit<PublishableRecord, 'contentHash'>,
): string;
```

### Rules

- **NODE-PUB-1** MUST compute `publishContentHash` as `sha256(markdown + sorted diagram hashes + JSON of {title, the Backstage link, status.id, tags, owner, deciders, and where it goes: location, unit, orgPath and the layout})`, where the layout is what the backend passes: the publisher's `layoutKey` and the parent page, so that either one changing moves the page. A result MAY carry `warnings` (`DRIFT_DETECTED`, `RESTRICTION_CHECK_FAILED`) for a publish that went ahead.

### Tests

- [x] **T-NODE-PUB-1** the hash is stable under diagram reordering, and changes when the title, status, unit, org path, location or layout changes (NODE-PUB-1)

## 5. Diagram renderer interface (ADR016)

### Interface

```ts
export interface DiagramRenderer {
  readonly id: string;
  supports(type: DiagramType): boolean;
  render(
    type: DiagramType,
    source: string,
    format: 'svg' | 'png',
    signal: AbortSignal,
  ): Promise<Buffer>;
}
```

## 6. Settings resolution (ADR004, ADR013, ADR018)

### Purpose

This is the one place where effective settings are computed. The scanner, authoring, publishing and the UI's "why is this set?" tooltip all use it.

### Interface

```ts
export interface OrgUnitSettings {
  authoringMode?: 'readonly' | 'pr' | 'db';
  authoringTarget?: 'central' | 'component' | 'ask';
  defaultTemplate?: Partial<Record<DecisionKind, string>>;
  lifecycle?: Partial<Record<DecisionKind, string>>;
  confluence?: {
    space?: string;
    enabled?: boolean;
    mode?: 'auto' | 'manual';
    allowPrivate?: boolean;
    parentPageId?: string;
  };
}
export interface AppDefaults {
  authoring: {
    mode: 'readonly' | 'pr' | 'db';
    target: 'central' | 'component' | 'ask';
  };
  templates: Partial<Record<DecisionKind, string>>;
  lifecycles: Partial<Record<DecisionKind, string>>;
  confluence: {
    enabled: boolean;
    mode: 'auto' | 'manual';
    allowedSpaces: string[];
    defaultSpace?: string;
    allowPrivate: boolean;
  };
}
export type SettingsLayer =
  | 'frontmatter'
  | 'scope'
  | 'repo'
  | 'org'
  | 'template'
  | 'app'
  | 'builtin';
export interface ResolvedSettings {
  kind: DecisionKind;
  scopeId: string;
  location: 'central' | 'service';
  org?: string;
  owner?: string;
  tags: string[];
  decisionFor: string[];
  template?: string;
  lifecycle: Lifecycle;
  numbering: 'sequential' | 'date' | 'none';
  numberingScope: 'directory' | 'scope' | 'repo';
  authoring: {
    mode: 'readonly' | 'pr' | 'db';
    target: 'central' | 'component' | 'ask';
  };
  publish: {
    confluence: {
      enabled: boolean;
      mode: 'auto' | 'manual';
      space?: string;
      parentPageId?: string;
      allowPrivate: boolean;
    };
  };
  sources: Record<string, SettingsLayer>;
  warnings: RecordWarningCode[];
}
export function matchScope(
  repoConfig: RepoConfig | undefined,
  filePath: string,
): { scope: RepoScope; specificity: number } | undefined;
export function resolveSettings(input: {
  app: AppDefaults;
  lifecycles: LifecycleRegistry;
  templates: TemplateRegistry;
  org?: OrgUnitSettings;
  repo?: RepoConfig;
  scope?: RepoScope;
  frontmatter?: Partial<ParsedRecord>;
}): ResolvedSettings;
```

### Rules

- **NODE-SET-1** MUST make `matchScope` treat a directory path `p` as `p/**/*.md`, and match with `minimatch`.
- **NODE-SET-2** MUST make `matchScope` pick the scope with the most literal (non-glob) path segments. On a tie, the earlier entry wins.
- **NODE-SET-3** MUST resolve each scalar key with the precedence frontmatter > scope > repo > org > app.
- **NODE-SET-4** MUST compute `tags` as the de-duplicated, lower-cased union of all layers.
- **NODE-SET-5** MUST resolve `lifecycle` with the precedence scope > org (per kind) > template `defaultLifecycle` > app (per kind) > `registry.defaultFor(kind)`. The template is the one the parser found in the record’s text (NODE-SET-11), or else the one the scope, org or app layers name.
- **NODE-SET-11** MUST take, as the template for NODE-SET-5, the `detectedTemplate` of the input when it is a registered template of the record’s kind. The app default template only names a template for a record that detection cannot place, so it does not outrank what the text turned out to be. A detected template that is unknown, of the other kind, or without a `defaultLifecycle` changes nothing, and a `defaultLifecycle` that is not registered falls back to the next layer with `UNKNOWN_LIFECYCLE` (NODE-SET-6).
- **NODE-SET-6** MUST fall back to the next layer, and add `UNKNOWN_LIFECYCLE` to `warnings`, when a referenced lifecycle id is not registered.
- **NODE-SET-7** MUST take `publish.confluence.allowPrivate` only from the org or app layer (ADR015 §3).
- **NODE-SET-8** MUST drop a repo-layer or scope-layer `publish.confluence.space` that is not in `app.confluence.allowedSpaces`, and fall back to the next layer.
- **NODE-SET-9** MUST record, in `sources`, which layer supplied each resolved key.
- **NODE-SET-10** MUST return scope id `default` when no scope matches.

### Tests

- [x] **T-NODE-SET-11** a template found in the text gives its lifecycle, beats the app default template, loses to a scope or an org unit, and an unknown, other-kind or lifecycle-less template changes nothing (NODE-SET-11)
- [ ] **T-NODE-SET-1** a table-driven test with at least 25 cases covering NODE-SET-1 … NODE-SET-10. It MUST include: each precedence layer winning; tag union; the private guard; the space guard; an unknown lifecycle; glob specificity ties; no match.

## 7. Store service and extension points

### Interface

```ts
export type RecordWarningCode =
  | ParseWarningCode
  | 'BROKEN_LINK'
  | 'UNKNOWN_TAG'
  | 'UNKNOWN_LIFECYCLE'
  | 'MIRROR_CONFLICT'
  | 'PUBLISH_FAILED'
  | 'DRIFT_DETECTED'
  | 'RESTRICTION_CHECK_FAILED'
  | 'TRANSITION_NOT_ALLOWED';
export interface DecisionRecordsStore {
  getScanState(
    repoKey: string,
  ): Promise<
    | { headSha?: string; activityCursor?: string; visibility?: string }
    | undefined
  >;
  setScanState(
    repoKey: string,
    s: {
      headSha?: string;
      activityCursor?: string;
      visibility?: string;
      lastScanAt: string;
      lastError?: string;
    },
  ): Promise<void>;
  getEmittedRefs(locationKey: string): Promise<string[]>;
  setEmittedRefs(locationKey: string, refs: string[]): Promise<void>;
  listOrgUnits(): Promise<OrgUnit[]>;
  getOrgSettings(groupRef: string): Promise<OrgUnitSettings | undefined>;
  listOrgRules(): Promise<OrgRule[]>;
  markOrgUnitShadowed(unitId: string, shadowed: boolean): Promise<void>;
  listDrafts(opts: {
    cursor?: string;
    limit: number;
  }): Promise<{ items: DraftRecord[]; nextCursor?: string }>;
  recordStatusObservation(
    entityRef: string,
    status: string,
    category: StatusCategory,
    observedAt: string,
  ): Promise<void>;
  ingestActivity(repoKey: string, activity: RepoActivity): Promise<void>;
  addWarning(
    entityRef: string,
    code: RecordWarningCode,
    detail?: string,
  ): Promise<void>;
  clearWarnings(entityRef: string, codes?: RecordWarningCode[]): Promise<void>;
  getLifecycles(): Promise<Lifecycle[]>;
  getTemplates(): Promise<TemplateDefinition[]>;
}
export const decisionRecordsStoreServiceRef: ServiceRef<
  DecisionRecordsStore,
  'plugin'
>;

export const decisionTemplatesExtensionPoint: ExtensionPoint<{
  addTemplates(...t: TemplateDefinition[]): void;
  addLifecycles(...l: Lifecycle[]): void;
}>;
export const decisionScmExtensionPoint: ExtensionPoint<{
  addScmProvider(p: ScmProvider): void;
}>;
export const decisionPublishersExtensionPoint: ExtensionPoint<{
  addPublisher(p: DecisionRecordPublisher): void;
}>;
export const decisionRenderersExtensionPoint: ExtensionPoint<{
  addRenderer(r: DiagramRenderer): void;
}>;
```

### Rules

- **NODE-EXT-1** MUST create the extension points with `createExtensionPoint` and these ids: `decision-records.templates`, `decision-records.scm`, `decision-records.publishers`, `decision-records.renderers`.
- **NODE-EXT-2** MUST create the store ref with `createServiceRef` (scope `plugin`, id `decision-records.store`) **without** a default factory. The backend provides the factory (BE-STORE-1 in SPEC-04).

## 8. Redaction, hashing and limits

### Interface

```ts
export function redact(input: string, secrets: string[]): string; // secrets shorter than 6 chars are ignored
export function redactError(e: unknown, secrets: string[]): Error; // walks message + cause chain
export function sha256Hex(s: string | Buffer): string;
export const LIMITS = {
  recordBytes: 1_048_576,
  repoConfigBytes: 65_536,
  diagramSourceBytes: 262_144,
  diagramOutputBytes: 5_242_880,
  diagramsPerRecord: 50,
  renderTimeoutMs: 10_000,
  webhookBodyBytes: 1_048_576,
  prFiles: 20,
  listLimitDefault: 25,
  listLimitMax: 100,
  perHostConcurrency: 4,
} as const;
```

### Rules

- **NODE-SEC-1** MUST pass every outbound HTTP error through `redactError` before it is logged or rethrown.
- **NODE-SEC-2** MUST make `redact` replace every occurrence of every secret with `***`.

### Tests

- [x] **T-NODE-SEC-7** `failureCause` keeps one line and drops credentials, query strings and quoted content
- [ ] **T-NODE-SEC-1** a token in a URL, an echoed `Authorization` header, and a nested `cause` are all redacted (NODE-SEC-1, NODE-SEC-2)

## Additional coverage tests

These tests cover MUST rules that the area test lists above do not.

- [ ] **T-NODE-COV-1** a login without a matching User annotation → `authorRef` undefined; with annotation → user ref (covers NODE-ACT-2)
- [ ] **T-NODE-COV-2** each extension point id equals the documented string (covers NODE-EXT-1)
- [ ] **T-NODE-COV-3** `decisionRecordsStoreServiceRef` has scope `plugin` and no default factory (startTestBackend without the backend fails with a missing-service error) (covers NODE-EXT-2)

## Done when

- [ ] Every T-NODE test passes with 100% coverage.
- [ ] `scmProviderContract` is exported from `./testUtils`.
- [ ] The API report has no warnings.
