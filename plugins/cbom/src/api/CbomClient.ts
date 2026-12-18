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
  type OAuthApi,
} from '@backstage/frontend-plugin-api';
import { ResponseError } from '@backstage/errors';
import type {
  AlgorithmUse,
  AssetDetails,
  AssetPage,
  AssetQuery,
  AssetStatusDefinition,
  CbomSummary,
  ExpiringCertificate,
  Page,
  Portfolio,
  PortfolioComponentPage,
} from '@gpachnanda/plugin-cbom-common';

/** A component, as the catalog names it. @public */
export interface ComponentName {
  namespace: string;
  name: string;
}

/** Whether a decision can be proposed, and why not. @public */
export interface ProposeCapability {
  canPropose: boolean;
  reason?: string;
}

/** A decision to propose for an asset. @public */
export interface Proposal {
  /** entity reference of the component */
  componentRef: string;
  asset: string;
  title: string;
  context: string;
  options: string;
  outcome: string;
}

/** What the cbom backend answers, and the one thing asked of decision records. @public */
export interface CbomApi {
  statuses(): Promise<AssetStatusDefinition[]>;
  summary(component: ComponentName): Promise<CbomSummary>;
  assets(component: ComponentName, query: AssetQuery): Promise<AssetPage>;
  asset(component: ComponentName, id: string): Promise<AssetDetails>;
  file(component: ComponentName): Promise<Blob>;
  portfolio(): Promise<Portfolio>;
  ownerComponents(
    owner: string,
    offset: number,
  ): Promise<PortfolioComponentPage>;
  algorithms(offset: number): Promise<Page<AlgorithmUse>>;
  certificates(offset: number): Promise<Page<ExpiringCertificate>>;
  /** Whether this reader can propose a decision for the component, and why not (CBOM-UI-11). */
  canPropose(componentRef: string): Promise<ProposeCapability>;
  /** Opens a pull request with a proposed ADR and gives its address. */
  propose(proposal: Proposal): Promise<string>;
}

/** @public */
export const cbomApiRef = createApiRef<CbomApi>({ id: 'plugin.cbom.service' });

/** How many of anything are shown at a time. */
export const PAGE_SIZE = 25;

const pathOf = (c: ComponentName) =>
  `/components/${encodeURIComponent(c.namespace)}/${encodeURIComponent(
    c.name,
  )}`;

const query = (values: object) => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  return params;
};

/** @internal */
export class CbomClient implements CbomApi {
  constructor(
    private readonly o: {
      discoveryApi: Pick<DiscoveryApi, 'getBaseUrl'>;
      fetchApi: Pick<FetchApi, 'fetch'>;
      /** The user's own GitHub sign-in, when the app has one. Optional so that the plugin works without it. */
      githubAuthApi?: Pick<OAuthApi, 'getAccessToken'>;
    },
  ) {}

  /**
   * The user's own GitHub token for opening a pull request (BE-AUTH-11), or nothing: asked for without a prompt,
   * so a user who has not signed in to GitHub is not interrupted, and sent to decision records only.
   */
  private async githubHeaders(): Promise<Record<string, string>> {
    try {
      const token = await this.o.githubAuthApi?.getAccessToken('repo', {
        optional: true,
      });
      return token ? { 'X-GitHub-Token': token } : {};
    } catch {
      return {};
    }
  }

  private async request(plugin: string, path: string, init?: RequestInit) {
    const base = await this.o.discoveryApi.getBaseUrl(plugin);
    const res = await this.o.fetchApi.fetch(`${base}${path}`, init);
    if (!res.ok) throw await ResponseError.fromResponse(res);
    return res;
  }

  private async get<T>(path: string): Promise<T> {
    return (await (await this.request('cbom', path)).json()) as T;
  }

  async statuses() {
    return (await this.get<{ items: AssetStatusDefinition[] }>('/statuses'))
      .items;
  }

  summary(component: ComponentName) {
    return this.get<CbomSummary>(pathOf(component));
  }

  assets(component: ComponentName, q: AssetQuery) {
    return this.get<AssetPage>(`${pathOf(component)}/assets?${query(q)}`);
  }

  asset(component: ComponentName, id: string) {
    return this.get<AssetDetails>(
      `${pathOf(component)}/assets/${encodeURIComponent(id)}`,
    );
  }

  async file(component: ComponentName) {
    return (await this.request('cbom', `${pathOf(component)}/file`)).blob();
  }

  portfolio() {
    return this.get<Portfolio>('/portfolio');
  }

  ownerComponents(owner: string, offset: number) {
    return this.get<PortfolioComponentPage>(
      `/portfolio/components?${query({ owner, offset, limit: PAGE_SIZE })}`,
    );
  }

  algorithms(offset: number) {
    return this.get<Page<AlgorithmUse>>(
      `/algorithms?${query({ offset, limit: PAGE_SIZE })}`,
    );
  }

  certificates(offset: number) {
    return this.get<Page<ExpiringCertificate>>(
      `/certificates?${query({ offset, limit: PAGE_SIZE })}`,
    );
  }

  async canPropose(componentRef: string) {
    const res = await this.request(
      'decision-records',
      `/authoring/capability?${query({ componentRef })}`,
      { headers: await this.githubHeaders() },
    );
    return (await res.json()) as ProposeCapability;
  }

  async propose(p: Proposal) {
    const listed = await (
      await this.request('decision-records', '/templates?kind=ADR')
    ).json();
    const res = await this.request('decision-records', '/records/pr', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(await this.githubHeaders()),
      },
      body: JSON.stringify({
        kind: 'ADR',
        templateId: listed.items[0]?.id,
        target: 'component',
        componentRef: p.componentRef,
        title: p.title,
        decisionFor: [p.componentRef],
        // a list in front matter cannot hold these
        crypto: [p.asset.replace(/[,[\]]/g, ' ')],
        // the sections an ADR template requires
        sections: {
          'Context and Problem Statement': p.context,
          'Considered Options': p.options,
          'Decision Outcome': p.outcome,
        },
      }),
    });
    return (await res.json()).prs[0].url as string;
  }
}
