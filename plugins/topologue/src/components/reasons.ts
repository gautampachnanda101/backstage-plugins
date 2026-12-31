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

import type { ExportState } from '@gpachnanda/plugin-topologue-common';

/** Why there is nothing to show, and what to do about it (TOPO-UI-4). */
export const REASONS: Record<Exclude<ExportState, 'ok'>, string> = {
  'no-uuid':
    'This entity names no workspace. Run `topo uuid` in the workspace, then put the uuid it prints in the topologue.dev/workspace annotation.',
  'no-source':
    'This entity has no backstage.io/source-location annotation, so there is nowhere to look for its export. Add one, or name the export with the topologue.dev/location annotation.',
  'no-export':
    'No export was found. Run `topo export <workspace> --format svg --out architecture` and commit the result, which includes manifest.json.',
  ambiguous:
    'More than one workspace carries the same uuid, so none is shown. Give each workspace its own uuid with `topo uuid`, or name the right export with topologue.dev/location.',
  unsupported:
    'The manifest was written by a newer version of topo than this plugin reads. Update the plugin.',
  invalid:
    'The manifest cannot be read. Run `topo export` again and commit manifest.json with the pictures.',
  error: 'Reading the export failed. Try again later.',
};
