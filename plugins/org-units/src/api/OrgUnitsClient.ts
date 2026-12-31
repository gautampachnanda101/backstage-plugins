import {
  createApiRef,
  DiscoveryApi,
  FetchApi,
} from '@backstage/core-plugin-api';
import { ResponseError } from '@backstage/errors';
import type { OrgUnit, OrgUnitView } from '@gpachnanda/plugin-org-units-common';

/** A workspace that a unit's groups own, as the topologue backend lists it (TOPO-ORG-1). @public */
export interface ArchitectureItem {
  entityRef: string;
  state: string;
  workspace?: { id: string; title: string };
}

/** Client for the org-units backend. @public */
export interface OrgUnitsApi {
  list(): Promise<OrgUnitView[]>;
  create(unit: OrgUnit): Promise<OrgUnit>;
  remove(id: string): Promise<void>;
  /** Whether the topologue backend answers. Optional: without it the answer is no, and it never throws (TOPO-LINK-4). */
  hasArchitecture(): Promise<boolean>;
  /** The workspaces owned by any of the groups, at most 100; throws when the topologue backend answers an error. */
  architecture(groupRefs: string[]): Promise<ArchitectureItem[]>;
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

  async hasArchitecture() {
    try {
      const base = await this.discoveryApi.getBaseUrl('topologue');
      return (await this.fetchApi.fetch(`${base}/workspaces?limit=1`)).ok;
    } catch {
      return false;
    }
  }

  async architecture(groupRefs: string[]) {
    const base = await this.discoveryApi.getBaseUrl('topologue');
    const owners = groupRefs.map(r => `owner=${encodeURIComponent(r)}`);
    const res = await this.fetchApi.fetch(
      `${base}/workspaces?${['limit=100', ...owners].join('&')}`,
    );
    if (!res.ok) throw await ResponseError.fromResponse(res);
    return ((await res.json()) as { items: ArchitectureItem[] }).items;
  }
}
