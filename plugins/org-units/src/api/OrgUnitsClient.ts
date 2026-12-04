import {
  createApiRef,
  DiscoveryApi,
  FetchApi,
} from '@backstage/core-plugin-api';
import { ResponseError } from '@backstage/errors';
import type {
  OrgUnit,
  OrgUnitView,
} from '@backstage-community/plugin-org-units-common';

/** Client for the org-units backend. @public */
export interface OrgUnitsApi {
  list(): Promise<OrgUnitView[]>;
  create(unit: OrgUnit): Promise<OrgUnit>;
  remove(id: string): Promise<void>;
}

/** @public */
export const orgUnitsApiRef = createApiRef<OrgUnitsApi>({
  id: 'plugin.org-units.service',
});

/** @internal */
export class OrgUnitsClient implements OrgUnitsApi {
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
    const base = await this.discoveryApi.getBaseUrl('org-units');
    const res = await (init
      ? this.fetchApi.fetch(`${base}${path}`, init)
      : this.fetchApi.fetch(`${base}${path}`));
    if (!res.ok) throw await ResponseError.fromResponse(res);
    return init?.method === 'DELETE'
      ? (undefined as T)
      : ((await res.json()) as T);
  }

  async list() {
    return (await this.request<{ items: OrgUnitView[] }>('/units')).items;
  }

  create(unit: OrgUnit) {
    return this.request<OrgUnit>('/units', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(unit),
    });
  }

  remove(id: string) {
    return this.request<void>(`/units/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  }
}
