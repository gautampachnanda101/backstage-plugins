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

import type { SourceState } from './stale';

/** The annotation that names a workspace by its uuid, which never changes (ADR031). @public */
export const WORKSPACE_ANNOTATION = 'topologue.dev/workspace';
/** The kinds that have an Architecture tab: only these are listed, searched and linked (SPEC-13 §7). @public */
export const ARCHITECTURE_KINDS = ['component', 'system', 'domain'] as const;
/** The annotation that says where the export folder or its manifest is: a URL, or a path below the source. @public */
export const LOCATION_ANNOTATION = 'topologue.dev/location';
/** The annotation `topo export --format backstage` puts on an entity for the element it draws. @public */
export const PATH_ANNOTATION = 'topologue.dev/path';

/**
 * What came of looking for an entity's export (TOPO-COL-1). `ok` has a manifest; `no-export` found none;
 * `ambiguous` found two workspaces with the one uuid; `unsupported` and `invalid` found a manifest it cannot read;
 * `no-uuid` and `no-source` mean the entity cannot be looked up; `error` means a read failed.
 * @public
 */
export type ExportState =
  | 'ok'
  | 'no-export'
  | 'ambiguous'
  | 'unsupported'
  | 'invalid'
  | 'no-uuid'
  | 'no-source'
  | 'error';

/** One file of an export, by its path below the export folder. @public */
export interface ExportFileInfo {
  format: string;
  path: string;
}

/** What is known about an entity's export. Nothing in it can hold a credential (TOPO-FILE-5). @public */
export interface ExportSummary {
  entityRef: string;
  state: ExportState;
  /** why there is nothing to show, in words that repeat no file */
  message?: string;
  /** the manifest's address without query or user information */
  location?: string;
  workspace?: { id: string; uuid?: string; title: string };
  /** the version of `topo` that wrote the export */
  toolVersion?: string;
  formats?: string[];
  files?: ExportFileInfo[];
  /** whether the export matches its source; only for an `ok` export */
  source?: SourceState;
  collectedAt?: string;
}

/** A page of a list (TOPO-FILE-4). @public */
export interface ExportPage<T> {
  items: T[];
  total: number;
  offset: number;
  limit: number;
}

/** Why a catalog diagram has no picture: the package is not installed, it failed, or it refused the text. @public */
export type DiagramUnavailableReason = 'not-installed' | 'failed' | 'rejected';

/** The answer for a System or a Domain of the catalog: always the text, and the picture when it could be drawn (TOPO-CAT-9). @public */
export interface CatalogDiagram {
  /** the workspace text, which `topo` can check and export */
  text: string;
  /** the picture, made safe */
  svg?: string;
  problems: string[];
  /** how many entities were not drawn because there were more than the limit */
  leftOut: number;
  renderer: 'available' | 'unavailable';
  reason?: DiagramUnavailableReason;
}

/** What other plugins may know about an entity's architecture export, from a page of `/facts` (TOPO-INS-1). @public */
export interface ArchitectureFact {
  entityRef: string;
  state: ExportState;
  /** the workspace's title, when an export was read */
  workspace?: string;
  /** whether the export matches its source; only for an `ok` export */
  source?: SourceState;
  /** true only when the source is `current`, never for `unknown` (TOPO-STALE-2) */
  current: boolean;
  hasOwner: boolean;
}

/** One element of a workspace's first picture, from a page of `/elements` (TOPO-SRCH-1). @public */
export interface ArchitectureElement {
  entityRef: string;
  /** the workspace's title */
  workspace: string;
  /** the picture the element was read from */
  file: string;
  path: string;
  id?: string;
  label: string;
}
