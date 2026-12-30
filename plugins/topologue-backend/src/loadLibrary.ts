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

import type { DiagramLibrary } from './CatalogDiagramService';

const NOT_FOUND = ['MODULE_NOT_FOUND', 'ERR_MODULE_NOT_FOUND'];

/** Loads the package (or module path) when it is installed. Gives nothing when it is not; a package that is there but broken is an error. */
export async function loadLibrary(
  name: string,
): Promise<DiagramLibrary | undefined> {
  let loaded: any;
  try {
    loaded = await import(name);
  } catch (error) {
    if (NOT_FOUND.includes((error as { code?: string }).code ?? '')) {
      return undefined;
    }
    throw error;
  }
  const render = loaded.render;
  return typeof render === 'function' ? { render } : undefined;
}
