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

import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { LifecycleRegistry } from '../lifecycle';
import { parseRecord } from '../parser/parseRecord';
import { TemplateRegistry } from './registry';

const DIR = join(__dirname, '../../../../examples/decision-formats');
const registry = new TemplateRegistry();
const lifecycle = new LifecycleRegistry().defaultFor('ADR');

/** the template each example is written in, by file name */
const EXPECTED: Record<string, string> = {
  '0001-publish-order-events-through-the-gateway.md': 'edgex',
  '0002-rate-limit-public-apis-at-the-gateway.md': 'gareth-morgan',
  '0003-keep-customer-documents-in-regional-storage.md': 'gig-cymru',
  '0004-use-logical-replication-for-the-reporting-copy.md': 'itd',
  '0005-architecture-of-the-checkout-service.md': 'arc42',
};

const parse = (name: string) =>
  parseRecord({
    content: readFileSync(join(DIR, name), 'utf8'),
    path: `decisions/formats/${name}`,
    kind: 'ADR',
    lifecycle,
    registry,
  });

describe('the example records of the templates added from the architecture-decision-record repository', () => {
  it('T-COM-TPL-9 has one example for each template that was added', () => {
    expect(readdirSync(DIR).sort()).toEqual(Object.keys(EXPECTED).sort());
  });

  for (const name of Object.keys(EXPECTED)) {
    it(`T-COM-TPL-9 ${name} is found to be ${EXPECTED[name]}, complete, and without a warning about its layout`, () => {
      const r = parse(name);
      expect(r.template).toBe(EXPECTED[name]);
      expect(r.completeness).toBe(1);
      expect(r.warnings.map(w => w.code)).not.toContain(
        'MISSING_REQUIRED_SECTION',
      );
      expect(r.warnings.map(w => w.code)).not.toContain('UNKNOWN_TEMPLATE');
      expect(r.title.length).toBeGreaterThan(5);
    });
  }
});
