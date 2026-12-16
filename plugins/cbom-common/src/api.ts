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

import type { AssetStatusDefinition } from './rules';
import type { CryptoAsset, CryptoAssetType } from './parse';

/** The annotation naming where a component's CBOM is: a URL, or a path below its source location. @public */
export const CBOM_LOCATION_ANNOTATION = 'cbom.backstage.io/location';

/** What is known about a component's CBOM. @public */
export type CbomState = 'ok' | 'missing' | 'invalid' | 'error';

/** An asset with the status the rules gave it. @public */
export type JudgedAsset = CryptoAsset & { status: string };

/** The CBOM of one component, without its assets. @public */
export interface CbomSummary {
  entityRef: string;
  state: CbomState;
  /** where the file is, without any query or user information */
  sourceUrl?: string;
  collectedAt?: string;
  specVersion?: string;
  total: number;
  truncated: boolean;
  /** assets per status id */
  counts: Record<string, number>;
  message?: string;
}

/** A page of assets. @public */
export interface AssetPage {
  items: JudgedAsset[];
  total: number;
}

/** What to list. @public */
export interface AssetQuery {
  status?: string;
  type?: CryptoAssetType;
  q?: string;
  offset?: number;
  limit?: number;
}

/** One owner's line of the portfolio. @public */
export interface PortfolioOwner {
  owner: string;
  components: number;
  /** components with no readable CBOM: missing, invalid or in error */
  unreadable: number;
  total: number;
  counts: Record<string, number>;
}

/** The whole portfolio. @public */
export interface Portfolio {
  statuses: AssetStatusDefinition[];
  owners: PortfolioOwner[];
}

/** A page of an owner's components. @public */
export interface PortfolioComponentPage {
  items: CbomSummary[];
  total: number;
}
