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
import { namesWorkspace } from './namesWorkspace';

const entity = (kind: string, annotations?: Record<string, string>): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind,
  metadata: { name: 'x', annotations },
});

describe('namesWorkspace', () => {
  it.each(['Component', 'System', 'Domain'])('is true for a %s that names a workspace', kind => {
    expect(namesWorkspace(entity(kind, { 'topologue.dev/workspace': 'u' }))).toBe(true);
  });

  it('is false for one that does not, and for another kind', () => {
    expect(namesWorkspace(entity('Component'))).toBe(false);
    expect(namesWorkspace(entity('Component', { other: 'x' }))).toBe(false);
    expect(namesWorkspace(entity('API', { 'topologue.dev/workspace': 'u' }))).toBe(false);
  });
});
