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

import type { AssetStatusDefinition, Judgement } from './rules';
import type { CryptoAsset, CryptoAssetType } from './parse';

/** The annotation naming where a component's CBOM is: a URL, or a path below its source location. @public */
export const CBOM_LOCATION_ANNOTATION = 'cbom.backstage.io/location';

/** What is known about a component's CBOM. @public */
export type CbomState = 'ok' | 'missing' | 'invalid' | 'error';

/** An asset with the status the rules gave it. @public */
export type JudgedAsset = CryptoAsset & Judgement;

/** A decision record that chose an asset. @public */
export interface AssetDecision {
  entityRef: string;
  title: string;
  status?: string;
  date?: string;
  owner?: string;
  /** named by the record's front matter, or by configuration */
  source: 'record' | 'config';
}

/** An asset with the decisions that chose it. @public */
export type ListedAsset = JudgedAsset & { decisions: AssetDecision[] };

/** One asset with everything the detail view shows. @public */
export type AssetDetails = ListedAsset & {
  /** other components, that the caller can read, whose CBOM has an asset of this name */
  alsoUsedBy: string[];
};

/** The CBOM of one component, without its assets. @public */
export interface CbomSummary {
  entityRef: string;
  state: CbomState;
  /** where the file is, without any query or user information */
  sourceUrl?: string;
  collectedAt?: string;
  specVersion?: string;
  /** when the CBOM says it was made */
  scannedAt?: string;
  total: number;
  truncated: boolean;
  /** assets per status id */
  counts: Record<string, number>;
  message?: string;
}

/** A page of assets. @public */
export interface AssetPage {
  items: ListedAsset[];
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
  /** assets with a flagged status */
  flagged: number;
  /** flagged assets that a decision record chose */
  decided: number;
}

/** The whole portfolio. @public */
export interface Portfolio {
  statuses: AssetStatusDefinition[];
  /** certificates that expire within `expiryWindowDays`, or have expired */
  expiring: number;
  expiryWindowDays: number;
  owners: PortfolioOwner[];
}

/** A page of an owner's components. @public */
export interface PortfolioComponentPage {
  items: CbomSummary[];
  total: number;
}

/** One asset name across the organisation. @public */
export interface AlgorithmUse {
  name: string;
  status: string;
  components: string[];
}

/** A certificate that expires soon. @public */
export interface ExpiringCertificate {
  entityRef: string;
  assetId: string;
  name: string;
  expires: string;
}

/** A page of anything. @public */
export interface Page<T> {
  items: T[];
  total: number;
}
