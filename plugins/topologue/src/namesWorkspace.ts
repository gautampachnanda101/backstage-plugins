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

import type { Entity } from '@backstage/catalog-model';
import {
  ARCHITECTURE_KINDS,
  WORKSPACE_ANNOTATION,
} from '@gpachnanda/plugin-topologue-common';

/** Only a component, system or domain that names a workspace has an architecture to show (SPEC-13 §7). */
export const namesWorkspace = (entity: Entity) =>
  (ARCHITECTURE_KINDS as readonly string[]).includes(
    entity.kind.toLowerCase(),
  ) && Boolean(entity.metadata.annotations?.[WORKSPACE_ANNOTATION]);
