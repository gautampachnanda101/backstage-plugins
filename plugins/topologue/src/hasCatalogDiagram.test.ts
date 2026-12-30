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

import { hasCatalogDiagram } from './hasCatalogDiagram';

const entity = (kind: string) => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind,
  metadata: { name: 'x' },
});

describe('hasCatalogDiagram', () => {
  it('T-TOPO-CAT-9 is true for a System and a Domain, whatever the case of the kind', () => {
    expect(hasCatalogDiagram(entity('System'))).toBe(true);
    expect(hasCatalogDiagram(entity('domain'))).toBe(true);
  });
  it('T-TOPO-CAT-9 is false for the rest', () => {
    expect(hasCatalogDiagram(entity('Component'))).toBe(false);
  });
});
