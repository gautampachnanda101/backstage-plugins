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

import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { techInsightsFactRetrieversExtensionPoint } from '@backstage-community/plugin-tech-insights-node';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { parse } from 'yaml';
import defaultExport, {
  createTopologueFactRetriever as exported,
  techInsightsModuleTopologue,
} from '../techInsights';
import { createTopologueFactRetriever } from './retriever';

describe('techInsightsModuleTopologue', () => {
  it('T-TOPO-INS-1 registers the architecture fact retriever, and is the default export', async () => {
    const addFactRetrievers = jest.fn();
    await startTestBackend({
      extensionPoints: [
        [techInsightsFactRetrieversExtensionPoint, { addFactRetrievers }],
      ],
      features: [
        techInsightsModuleTopologue,
        mockServices.rootConfig.factory(),
      ],
    });
    expect(addFactRetrievers).toHaveBeenCalledWith({
      topologueFactRetriever: expect.objectContaining({
        id: 'topologueFactRetriever',
      }),
    });
    expect(defaultExport).toBe(techInsightsModuleTopologue);
    expect(exported).toBe(createTopologueFactRetriever);
  });

  it('T-TOPO-INS-1 ships checks that use only the facts the retriever holds, on the kinds it covers', () => {
    const root = resolve(__dirname, '../..');
    const defaults = parse(
      readFileSync(resolve(root, 'tech-insights.defaults.yaml'), 'utf8'),
    );
    const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
    const retriever = createTopologueFactRetriever({});
    expect(
      defaults.techInsights.factRetrievers.topologueFactRetriever.cadence,
    ).toMatch(/\S+ \S+ \S+ \S+ \S+/);
    const checks = defaults.techInsights.factChecker.checks;
    expect(Object.keys(checks).sort()).toEqual([
      'architectureExportCurrentCheck',
      'architectureHasExportCheck',
    ]);
    for (const c of Object.values(checks) as Array<{
      type: string;
      factIds: string[];
      filter: { kind: string[] };
      rule: { conditions: { all: { fact: string }[] } };
    }>) {
      expect(c.type).toBe('json-rules-engine');
      expect(c.factIds).toEqual(['topologueFactRetriever']);
      expect(c.filter.kind).toEqual(['component', 'system', 'domain']);
      for (const cond of c.rule.conditions.all) {
        expect(Object.keys(retriever.schema)).toContain(cond.fact);
      }
    }
    expect(pkg.files).toContain('tech-insights.defaults.yaml');
  });
});
