import {
  createApiRef,
  DiscoveryApi,
  FetchApi,
} from '@backstage/core-plugin-api';
import { ResponseError } from '@backstage/errors';
import type {
  Adoption,
  Dashboard,
  Findings,
  Health,
  HealthPage,
  OrgUnit,
  RecordBody,
  About,
  ScmUsage,
  Scoring,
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
  recordHealth(ref: RecordRef): Promise<Health>;
  orgUnits(): Promise<OrgUnit[]>;
  findings(): Promise<Findings>;
  scoring(): Promise<Scoring>;
  about(): Promise<About>;
  scmUsage(): Promise<ScmUsage>;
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

  private async request<T>(path: string): Promise<T> {
    const base = await this.discoveryApi.getBaseUrl('decision-records');
    const res = await this.fetchApi.fetch(`${base}${path}`);
    if (!res.ok) throw await ResponseError.fromResponse(res);
    return (await res.json()) as T;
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

  scoring() {
    return this.request<Scoring>('/metrics/scoring');
  }

  about() {
    return this.request<About>('/about');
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
