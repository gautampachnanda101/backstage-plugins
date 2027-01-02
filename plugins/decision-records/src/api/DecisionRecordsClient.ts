import {
  createApiRef,
  DiscoveryApi,
  FetchApi,
} from '@backstage/core-plugin-api';
import { ResponseError } from '@backstage/errors';
import type {
  Adoption,
  CompliancePage,
  Contributor,
  EngagementRow,
  AttentionKind,
  AttentionPage,
  AttentionRank,
  ImpactRow,
  LinkRow,
  Neighbour,
  Page,
  RecordEngagement,
  SlaPage,
  Dashboard,
  Findings,
  Health,
  HealthPage,
  OrgUnit,
  RecordBody,
  About,
  RepositoryFacts,
  ScmUsage,
  Scoring,
  SavedSearch,
  SavedSearchInput,
  PublishChoice,
  PublishResult,
  PublishState,
  PublishTargets,
} from './types';

/** Client for the decision-records backend. @public */
export interface DecisionRecordsApi {
  dashboard(unit?: string): Promise<Dashboard>;
  adoption(unit?: string): Promise<Adoption>;
  healthPage(options: {
    unit?: string;
    cursor?: string;
    limit?: number;
  }): Promise<HealthPage>;
  recordBody(ref: RecordRef): Promise<RecordBody>;
  savedSearches: {
    list(): Promise<SavedSearch[]>;
    save(s: SavedSearchInput): Promise<SavedSearch>;
    remove(id: string): Promise<void>;
  };
  recordHealth(ref: RecordRef): Promise<Health>;
  /** The publishers, and which are enabled (FE-REC-6). */
  publishTargets(): Promise<PublishTargets>;
  /** Where the record was last published to each publisher (FE-REC-10). */
  publishStates(ref: RecordRef): Promise<PublishState[]>;
  /** Publishes one record to one publisher (FE-REC-11). */
  publish(ref: RecordRef, target: string): Promise<PublishResult>;
  publishMany(
    target: string,
    choice: PublishChoice,
  ): Promise<{ results: PublishResult[] }>;
  orgUnits(): Promise<OrgUnit[]>;
  findings(): Promise<Findings>;
  scoring(): Promise<Scoring>;
  about(): Promise<About>;
  repository(name: string): Promise<RepositoryFacts>;
  scmUsage(): Promise<ScmUsage>;
  engagement(
    o: PagedQuery & { repo?: string; sort?: string },
  ): Promise<Page<EngagementRow>>;
  contributors(o: PagedQuery & { role?: string }): Promise<Page<Contributor>>;
  sla(o: PagedQuery & { repo?: string; status?: string }): Promise<SlaPage>;
  compliance(
    o: PagedQuery & { repo?: string; template?: string },
  ): Promise<CompliancePage>;
  links(
    o: PagedQuery & { kind?: string; flag?: string },
  ): Promise<Page<LinkRow>>;
  impact(o: PagedQuery & { kind?: string }): Promise<Page<ImpactRow>>;
  attention(
    o: PagedQuery & { kind: AttentionKind; rank?: AttentionRank },
  ): Promise<AttentionPage>;
  recordEngagement(ref: RecordRef): Promise<RecordEngagement>;
  recordLinks(ref: RecordRef): Promise<{ ref: string; items: Neighbour[] }>;
}

/** The paging and unit filter every list accepts. @public */
export interface PagedQuery {
  unit?: string;
  limit?: number;
  cursor?: string;
}

/** Identifies an ADR or RFC. @public */
export interface RecordRef {
  kind: string;
  namespace: string;
  name: string;
}

/** @public */
export const decisionRecordsApiRef = createApiRef<DecisionRecordsApi>({
  id: 'plugin.decision-records.service',
});

const seg = encodeURIComponent;

/** @internal */
export class DecisionRecordsClient implements DecisionRecordsApi {
  private readonly discoveryApi: Pick<DiscoveryApi, 'getBaseUrl'>;
  private readonly fetchApi: FetchApi;

  constructor(o: {
    discoveryApi: Pick<DiscoveryApi, 'getBaseUrl'>;
    fetchApi: FetchApi;
  }) {
    this.discoveryApi = o.discoveryApi;
    this.fetchApi = o.fetchApi;
  }

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    const base = await this.discoveryApi.getBaseUrl('decision-records');
    const url = `${base}${path}`;
    const res = await (init
      ? this.fetchApi.fetch(url, init)
      : this.fetchApi.fetch(url));
    if (!res.ok) throw await ResponseError.fromResponse(res);
    return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
  }

  private query(params: Record<string, string | number | undefined>): string {
    const q = Object.entries(params).filter(
      ([, v]) => v !== undefined && v !== '',
    );
    return q.length
      ? `?${q.map(([k, v]) => `${k}=${seg(String(v))}`).join('&')}`
      : '';
  }

  findings() {
    return this.request<Findings>('/findings');
  }

  readonly savedSearches = {
    list: async () =>
      (await this.request<{ items: SavedSearch[] }>('/saved-searches')).items,
    save: (s: SavedSearchInput) =>
      this.request<SavedSearch>('/saved-searches', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(s),
      }),
    remove: (id: string) =>
      this.request<void>(`/saved-searches/${seg(id)}`, { method: 'DELETE' }),
  };

  scoring() {
    return this.request<Scoring>('/metrics/scoring');
  }

  about() {
    return this.request<About>('/about');
  }

  repository(name: string) {
    return this.request<RepositoryFacts>(`/metrics/repositories/${seg(name)}`);
  }

  scmUsage() {
    return this.request<ScmUsage>('/scm-usage');
  }

  dashboard(unit?: string) {
    return this.request<Dashboard>(`/metrics/dashboard${this.query({ unit })}`);
  }

  adoption(unit?: string) {
    return this.request<Adoption>(`/metrics/adoption${this.query({ unit })}`);
  }

  healthPage({
    unit,
    limit,
    cursor,
  }: {
    unit?: string;
    cursor?: string;
    limit?: number;
  }) {
    return this.request<HealthPage>(
      `/metrics/health${this.query({ unit, limit, cursor })}`,
    );
  }

  engagement({
    unit,
    repo,
    sort,
    limit,
    cursor,
  }: PagedQuery & { repo?: string; sort?: string }) {
    return this.request<Page<EngagementRow>>(
      `/metrics/engagement${this.query({ unit, repo, sort, limit, cursor })}`,
    );
  }

  contributors({ unit, role, limit, cursor }: PagedQuery & { role?: string }) {
    return this.request<Page<Contributor>>(
      `/metrics/contributors${this.query({ unit, role, limit, cursor })}`,
    );
  }

  sla({
    unit,
    repo,
    status,
    limit,
    cursor,
  }: PagedQuery & { repo?: string; status?: string }) {
    return this.request<SlaPage>(
      `/metrics/sla${this.query({ unit, repo, status, limit, cursor })}`,
    );
  }

  compliance({
    unit,
    repo,
    template,
    limit,
    cursor,
  }: PagedQuery & { repo?: string; template?: string }) {
    return this.request<CompliancePage>(
      `/metrics/compliance${this.query({
        unit,
        repo,
        template,
        limit,
        cursor,
      })}`,
    );
  }

  links({
    unit,
    kind,
    flag,
    limit,
    cursor,
  }: PagedQuery & { kind?: string; flag?: string }) {
    return this.request<Page<LinkRow>>(
      `/metrics/links${this.query({ unit, kind, flag, limit, cursor })}`,
    );
  }

  impact({ unit, kind, limit, cursor }: PagedQuery & { kind?: string }) {
    return this.request<Page<ImpactRow>>(
      `/metrics/impact${this.query({ unit, kind, limit, cursor })}`,
    );
  }

  attention({
    kind,
    rank,
    unit,
    limit,
    cursor,
  }: PagedQuery & { kind: AttentionKind; rank?: AttentionRank }) {
    return this.request<AttentionPage>(
      `/metrics/attention${this.query({ kind, rank, unit, limit, cursor })}`,
    );
  }

  recordEngagement(r: RecordRef) {
    return this.request<RecordEngagement>(
      `/records/${seg(r.kind.toLowerCase())}/${seg(r.namespace)}/${seg(
        r.name,
      )}/engagement`,
    );
  }

  recordLinks(r: RecordRef) {
    return this.request<{ ref: string; items: Neighbour[] }>(
      `/records/${seg(r.kind.toLowerCase())}/${seg(r.namespace)}/${seg(
        r.name,
      )}/links`,
    );
  }

  publishTargets() {
    return this.request<PublishTargets>('/publish/targets');
  }

  publishStates(r: RecordRef) {
    return this.request<PublishState[]>(
      `/records/${seg(r.kind.toLowerCase())}/${seg(r.namespace)}/${seg(
        r.name,
      )}/publish`,
    );
  }

  publishMany(target: string, choice: PublishChoice) {
    return this.request<{ results: PublishResult[] }>(
      `/publish/${seg(target)}`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(choice),
      },
    );
  }

  publish(r: RecordRef, target: string) {
    return this.request<PublishResult>(
      `/records/${seg(r.kind.toLowerCase())}/${seg(r.namespace)}/${seg(
        r.name,
      )}/publish/${seg(target)}`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
      },
    );
  }

  recordBody(r: RecordRef) {
    return this.request<RecordBody>(
      `/records/${seg(r.kind.toLowerCase())}/${seg(r.namespace)}/${seg(
        r.name,
      )}/body`,
    );
  }

  recordHealth(r: RecordRef) {
    return this.request<Health>(
      `/records/${seg(r.kind.toLowerCase())}/${seg(r.namespace)}/${seg(
        r.name,
      )}/health`,
    );
  }

  async orgUnits() {
    return (await this.request<{ items: OrgUnit[] }>('/org-units')).items;
  }
}
