/*
 * Copyright 2026 The Backstage Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import {
  createApiRef,
  type DiscoveryApi,
  type FetchApi,
} from '@backstage/frontend-plugin-api';
import { ResponseError } from '@backstage/errors';
import type {
  AssetPage,
  AssetQuery,
  AssetStatusDefinition,
  CbomSummary,
  JudgedAsset,
} from '@gpachnanda/plugin-cbom-common';

/** A component, as the catalog names it. @public */
export interface ComponentName {
  namespace: string;
  name: string;
}

/** What the cbom backend answers. @public */
export interface CbomApi {
  statuses(): Promise<AssetStatusDefinition[]>;
  summary(component: ComponentName): Promise<CbomSummary>;
  assets(component: ComponentName, query: AssetQuery): Promise<AssetPage>;
  asset(component: ComponentName, id: string): Promise<JudgedAsset>;
}

/** @public */
export const cbomApiRef = createApiRef<CbomApi>({ id: 'plugin.cbom.service' });

const pathOf = (c: ComponentName) =>
  `/components/${encodeURIComponent(c.namespace)}/${encodeURIComponent(
    c.name,
  )}`;

/** @internal */
export class CbomClient implements CbomApi {
  constructor(
    private readonly o: {
      discoveryApi: Pick<DiscoveryApi, 'getBaseUrl'>;
      fetchApi: Pick<FetchApi, 'fetch'>;
    },
  ) {}

  private async get<T>(path: string): Promise<T> {
    const base = await this.o.discoveryApi.getBaseUrl('cbom');
    const res = await this.o.fetchApi.fetch(`${base}${path}`);
    if (!res.ok) throw await ResponseError.fromResponse(res);
    return (await res.json()) as T;
  }

  async statuses() {
    return (await this.get<{ items: AssetStatusDefinition[] }>('/statuses'))
      .items;
  }

  summary(component: ComponentName) {
    return this.get<CbomSummary>(pathOf(component));
  }

  assets(component: ComponentName, query: AssetQuery) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== '') params.set(key, String(value));
    }
    return this.get<AssetPage>(`${pathOf(component)}/assets?${params}`);
  }

  asset(component: ComponentName, id: string) {
    return this.get<JudgedAsset>(
      `${pathOf(component)}/assets/${encodeURIComponent(id)}`,
    );
  }
}
