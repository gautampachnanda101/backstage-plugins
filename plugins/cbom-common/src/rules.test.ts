import type { CryptoAsset } from './parse';
import {
  assetStatus,
  DEFAULT_RULES,
  DEFAULT_STATUSES,
  ruleSchema,
} from './rules';

const asset = (name: string, over: Partial<CryptoAsset> = {}): CryptoAsset => ({
  id: name,
  name,
  type: 'algorithm',
  locations: [],
  ...over,
});

describe('assetStatus', () => {
  it('T-CBOM-RULE-1 gives the first matching rule, on every condition', () => {
    const rules = [
      { status: 'a', names: ['X'], assetTypes: ['certificate' as const] },
      { status: 'b', primitives: ['hash'], modes: ['gcm'] },
      { status: 'c', maxQuantumLevel: 1 },
      { status: 'd', versionBelow: '1.2' },
    ];
    expect(assetStatus(asset('X', { type: 'certificate' }), rules)).toBe('a');
    expect(assetStatus(asset('X'), rules)).toBe('not-assessed');
    expect(
      assetStatus(asset('Y', { primitive: 'hash', mode: 'GCM' }), rules),
    ).toBe('b');
    expect(assetStatus(asset('Y', { primitive: 'hash' }), rules)).toBe(
      'not-assessed',
    );
    expect(assetStatus(asset('Y', { quantumLevel: 1 }), rules)).toBe('c');
    expect(assetStatus(asset('Y', { quantumLevel: 2 }), rules)).toBe(
      'not-assessed',
    );
    expect(assetStatus(asset('Y', { version: '1.1' }), rules)).toBe('d');
    expect(assetStatus(asset('Y', { version: '1' }), rules)).toBe('d');
    expect(assetStatus(asset('Y', { version: '1.2' }), rules)).toBe(
      'not-assessed',
    );
    expect(assetStatus(asset('Y', { version: '2.0' }), rules)).toBe(
      'not-assessed',
    );
  });

  it('T-CBOM-RULE-2 matches names against the parts of composite names', () => {
    const rules = [{ status: 'hit', names: ['rsa', 'DES'] }];
    for (const name of ['SHA256withRSA', 'RSA-2048', 'x_rsa', 'a+DES', 'des']) {
      expect([name, assetStatus(asset(name), rules)]).toEqual([name, 'hit']);
    }
    for (const name of ['3DES', 'RSAX', 'ARSA']) {
      expect([name, assetStatus(asset(name), rules)]).toEqual([
        name,
        'not-assessed',
      ]);
    }
  });

  it.each([
    ['MD5', {}, 'deprecated'],
    ['SHA-1', {}, 'deprecated'],
    ['SHA1withRSA', {}, 'deprecated'],
    ['3DES', {}, 'deprecated'],
    ['AES-128-ECB', { mode: 'ecb' }, 'deprecated'],
    ['TLS', { type: 'protocol', version: '1.1' }, 'deprecated'],
    ['TLS', { type: 'protocol', version: '1.3' }, 'acceptable'],
    ['RSA-2048', {}, 'quantum-vulnerable'],
    ['ECDH', {}, 'quantum-vulnerable'],
    ['Ed25519', {}, 'quantum-vulnerable'],
    [
      'NewSign',
      { primitive: 'signature', quantumLevel: 0 },
      'quantum-vulnerable',
    ],
    ['AES-256-GCM', {}, 'acceptable'],
    ['SHA-256', {}, 'acceptable'],
    ['ML-KEM-768', {}, 'acceptable'],
    // the names real CBOMs and certificates use
    ['TLSv1.1', { type: 'protocol', version: '1.1' }, 'deprecated'],
    ['TLSv1.1', { type: 'protocol' }, 'deprecated'],
    ['TLS 1.0', { type: 'protocol' }, 'deprecated'],
    ['TLSv1.2', { type: 'protocol', version: '1.2' }, 'acceptable'],
    ['SSLv3', { type: 'protocol' }, 'deprecated'],
    ['sha256WithRSAEncryption', {}, 'quantum-vulnerable'],
    ['rsaEncryption', {}, 'quantum-vulnerable'],
    ['id-ecPublicKey', {}, 'quantum-vulnerable'],
    ['ecdsa-with-SHA256', {}, 'quantum-vulnerable'],
    ['RSA2048', {}, 'quantum-vulnerable'],
    ['RS256', {}, 'quantum-vulnerable'],
    ['ES256', {}, 'quantum-vulnerable'],
    ['AES256', {}, 'acceptable'],
    ['Skipjack', {}, 'not-assessed'],
  ] as const)('T-CBOM-RULE-3 judges %s %j as %s', (name, over, status) => {
    expect(assetStatus(asset(name, over as Partial<CryptoAsset>))).toBe(status);
  });

  it('T-CBOM-RULE-3 ships statuses for every default rule, as data a config can replace', () => {
    const ids = DEFAULT_STATUSES.map(s => s.id);
    expect(ids).toContain('not-assessed');
    for (const rule of DEFAULT_RULES) {
      expect(ids).toContain(rule.status);
      expect(ruleSchema.parse(rule)).toEqual(rule);
    }
    expect(() => ruleSchema.parse({ status: 'x', nmaes: ['RSA'] })).toThrow();
  });
});
