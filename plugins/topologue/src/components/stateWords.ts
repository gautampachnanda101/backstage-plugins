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

import type { ExportSummary } from '@gpachnanda/plugin-topologue-common';

const NOT_AN_EXPORT: Record<Exclude<ExportSummary['state'], 'ok'>, string> = {
  'no-uuid': '– Names no workspace',
  'no-source': '– Has no source location',
  'no-export': '– No export found',
  ambiguous: '– Two workspaces share the uuid',
  unsupported: '– Written by a newer topo',
  invalid: '– Manifest cannot be read',
  error: '– Could not be read',
};

/**
 * The state of an export in a word with a symbol, so that no colour is needed to tell them apart (ADR017). A list reads
 * no source file, so for it an export is found, not yet known to be current: the tab of the entity says which.
 */
export const stateWords = (summary: ExportSummary) => {
  if (summary.state !== 'ok') return NOT_AN_EXPORT[summary.state];
  if (summary.source === 'current') return '✔ Current';
  return summary.source === 'out-of-date' ? '✖ Out of date' : '✔ Export found';
};
