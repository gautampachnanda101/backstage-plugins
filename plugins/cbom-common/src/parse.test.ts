import { CBOM_LIMITS, parseCbom } from './parse';

const doc = (components: unknown[]) => ({
  bomFormat: 'CycloneDX',
  specVersion: '1.6',
  components,
});
const asset = (name: string, cryptoProperties: unknown, over = {}) => ({
  type: 'cryptographic-asset',
  name,
  cryptoProperties,
  ...over,
});

describe('parseCbom', () => {
  it('T-CBOM-READ-1 finds the assets, nested ones too', () => {
    const out = parseCbom(
      doc([
        { type: 'library', name: 'openssl' },
        {
          type: 'application',
          name: 'api',
          components: [asset('AES-256', { assetType: 'algorithm' })],
        },
        asset('TLS', { assetType: 'protocol' }),
      ]),
    );
    expect(out.specVersion).toBe('1.6');
    expect(out.assets.map(a => [a.name, a.type])).toEqual([
      ['TLS', 'protocol'],
      ['AES-256', 'algorithm'],
    ]);
    expect(out.truncated).toBe(false);
    expect(parseCbom({ bomFormat: 'CycloneDX' }).assets).toEqual([]);
    // an entry that is not a component is passed over
    expect(parseCbom(doc(['junk', 7, null])).assets).toEqual([]);
  });

  it.each([null, 'text', { bomFormat: 'SPDX' }, { components: 'no' }])(
    'T-CBOM-READ-1 refuses %j without repeating it',
    input => {
      expect(() => parseCbom(input)).toThrow('not a CycloneDX JSON document');
    },
  );

  it('T-CBOM-READ-2 reads every field and keeps no key value', () => {
    const out = parseCbom(
      doc([
        asset(
          'RSA-2048',
          {
            assetType: 'algorithm',
            algorithmProperties: {
              primitive: 'signature',
              parameterSetIdentifier: '2048',
              mode: 'cbc',
              curve: 'P-256',
              nistQuantumSecurityLevel: 0,
            },
          },
          {
            'bom-ref': 'a1',
            evidence: {
              occurrences: [
                { location: 'src/jwt.ts', line: 41 },
                { location: 'src/x.ts' },
                { line: 3 },
              ],
            },
          },
        ),
        asset('*.acme.io', {
          assetType: 'certificate',
          certificateProperties: { notValidAfter: '2027-01-26T00:00:00Z' },
        }),
        asset('TLS', {
          assetType: 'protocol',
          protocolProperties: { version: '1.1' },
        }),
        asset('signing key', {
          assetType: 'related-crypto-material',
          relatedCryptoMaterialProperties: { value: 'TOP-SECRET' },
        }),
        asset('mystery', { assetType: 'something-new' }),
        { type: 'cryptographic-asset' },
      ]),
    );
    expect(out.assets[0]).toEqual({
      id: 'a1',
      name: 'RSA-2048',
      type: 'algorithm',
      primitive: 'signature',
      parameterSet: '2048',
      mode: 'cbc',
      curve: 'P-256',
      quantumLevel: 0,
      locations: [{ path: 'src/jwt.ts', line: 41 }, { path: 'src/x.ts' }],
    });
    expect(out.assets[1]).toMatchObject({
      type: 'certificate',
      expires: '2027-01-26T00:00:00Z',
    });
    expect(out.assets[2]).toMatchObject({ version: '1.1' });
    expect(out.assets[3].type).toBe('key');
    expect(out.assets[4].type).toBe('other');
    expect(out.assets[5]).toEqual({
      id: 'asset-6',
      name: 'unnamed',
      type: 'other',
      locations: [],
    });
    expect(JSON.stringify(out)).not.toContain('TOP-SECRET');
  });

  it('T-CBOM-READ-3 bounds assets, places and texts', () => {
    const many = Array.from({ length: CBOM_LIMITS.assets + 1 }, () =>
      asset('x'.repeat(500), { assetType: 'algorithm' }),
    );
    many[0] = asset(
      'x'.repeat(500),
      { assetType: 'algorithm' },
      {
        evidence: {
          occurrences: Array.from({ length: 30 }, () => ({ location: 'a' })),
        },
      },
    );
    const out = parseCbom(doc(many));
    expect(out.assets).toHaveLength(CBOM_LIMITS.assets);
    expect(out.truncated).toBe(true);
    expect(out.assets[0].name).toHaveLength(CBOM_LIMITS.text);
    expect(out.assets[0].locations).toHaveLength(CBOM_LIMITS.locations);
  });
});
