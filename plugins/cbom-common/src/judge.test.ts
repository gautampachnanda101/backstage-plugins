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

import { parseCbom } from './parse';
import { DEFAULT_RULES, DEFAULT_STATUSES, judge, matchesName } from './rules';

describe('why an asset has its status', () => {
  const [md5, unknown] = parseCbom({
    bomFormat: 'CycloneDX',
    metadata: { timestamp: '2026-12-16T00:00:00Z' },
    components: [
      {
        type: 'cryptographic-asset',
        name: 'MD5',
        evidence: {
          occurrences: [{ location: 'a.ts', additionalContext: 'checksums' }],
        },
      },
      { type: 'cryptographic-asset', name: 'house-cipher' },
    ],
  }).assets;

  it('T-CBOM-RULE-4 carries the reason, the replacement and the rule', () => {
    expect(judge(md5, DEFAULT_RULES)).toEqual({
      status: 'deprecated',
      rule: 'broken-hash-or-cipher',
      why: expect.stringContaining('broken'),
      replacement: expect.stringContaining('AES'),
    });
    expect(judge(unknown, DEFAULT_RULES)).toEqual({ status: 'not-assessed' });
    expect(judge(md5, [{ status: 'acceptable' }])).toEqual({
      status: 'acceptable',
    });
  });

  it('T-CBOM-RULE-4 reads what a place is used for and when the CBOM was made', () => {
    expect(md5.locations).toEqual([{ path: 'a.ts', use: 'checksums' }]);
    expect(
      parseCbom({
        bomFormat: 'CycloneDX',
        metadata: { timestamp: '2026-12-16T00:00:00Z' },
      }).scannedAt,
    ).toBe('2026-12-16T00:00:00Z');
    expect(
      parseCbom({ bomFormat: 'CycloneDX', metadata: 'odd' }).scannedAt,
    ).toBeUndefined();
  });

  it('matches a list of names against a composite name, and flags the bad statuses', () => {
    expect(matchesName('SHA256withRSA', ['rsa'])).toBe(true);
    expect(matchesName('3DES', ['DES'])).toBe(false);
    expect(DEFAULT_STATUSES.filter(s => s.flagged).map(s => s.id)).toEqual([
      'deprecated',
      'quantum-vulnerable',
    ]);
  });
});
