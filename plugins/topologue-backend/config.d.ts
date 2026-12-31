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

export interface Config {
  /** Architecture pictures that Topologue exports (SPEC-13). */
  topologue?: {
    /** When the manifests are collected: a Backstage schedule. Default every 30 minutes. */
    schedule?: {
      frequency: { minutes?: number; hours?: number } | { cron: string };
      timeout: { minutes?: number; hours?: number };
      initialDelay?: { seconds: number };
    };
    /** A larger manifest is not read. Default 2 MiB. */
    maxManifestBytes?: number;
    /** A larger picture is not served. Default 5 MiB. */
    maxFileBytes?: number;
    /** How long the answer to "is the export out of date" is kept. Default 300. */
    sourceCacheSeconds?: number;
    /** How many entities one picture of a System or a Domain holds at most; the rest are counted, not drawn. Default 300. */
    maxEntities?: number;
    /** The optional package that draws a workspace from text, or the path of its module. Default @gpachnanda/topologue. */
    library?: string;
    /** The search module (TOPO-SRCH-1), used only when `@gpachnanda/plugin-topologue-backend/search` is added to the backend. */
    search?: {
      /** When workspaces and elements are indexed: a Backstage schedule. Default every 30 minutes. */
      schedule?: {
        frequency: { minutes?: number; hours?: number } | { cron: string };
        timeout: { minutes?: number; hours?: number };
        initialDelay?: { seconds: number };
      };
    };
  };
}
