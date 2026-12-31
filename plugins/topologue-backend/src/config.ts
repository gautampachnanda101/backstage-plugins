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

import type { Config } from '@backstage/config';

/** When the manifests are collected. */
export interface TopologueSchedule {
  frequency: { minutes?: number; hours?: number } | { cron: string };
  timeout: { minutes?: number; hours?: number };
  initialDelay: { seconds: number };
}

/** What the `topologue` section of app-config says, with its defaults (SPEC-13 §3). */
export interface TopologueSettings {
  schedule: TopologueSchedule;
  maxManifestBytes: number;
  maxFileBytes: number;
  /** how long the answer to "is the export out of date" is kept, in seconds */
  sourceCacheSeconds: number;
  /** how many entities one catalog diagram holds at most (TOPO-CAT-5) */
  maxEntities: number;
  /** the package, or the path of the module, that draws a workspace from text (TOPO-CAT-6) */
  library: string;
}

/** Reads `topologue` from app-config. */
export function topologueSettingsFromConfig(config: Config): TopologueSettings {
  return {
    schedule: {
      frequency: { minutes: 30 },
      timeout: { minutes: 10 },
      initialDelay: { seconds: 15 },
      ...config.getOptional<Partial<TopologueSchedule>>('topologue.schedule'),
    },
    maxManifestBytes:
      config.getOptionalNumber('topologue.maxManifestBytes') ?? 2 * 1024 * 1024,
    maxFileBytes:
      config.getOptionalNumber('topologue.maxFileBytes') ?? 5 * 1024 * 1024,
    sourceCacheSeconds:
      config.getOptionalNumber('topologue.sourceCacheSeconds') ?? 300,
    maxEntities: config.getOptionalNumber('topologue.maxEntities') ?? 300,
    library:
      config.getOptionalString('topologue.library') ?? '@gpachnanda/topologue',
  };
}
