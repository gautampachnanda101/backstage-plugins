/**
 * The cryptography bills of materials of the examples (SPEC-12, examples/catalog/decision-scopes.yaml): CycloneDX CBOMs, as a
 * CI job such as CBOMkit would leave them beside the source. Every component of the example catalog names one, so the
 * Cryptography tab can be tried on any of them. `scripts/build-demo-fixtures.mjs` writes each into its demo repository.
 *
 * The files differ on purpose: a clean one, one with a broken hash, one with an old TLS version, one that already uses a
 * post-quantum key exchange, one with an expiring certificate, and one the vendor of a system with no repository supplied.
 */

export const cryptoAsset = (name, cryptoProperties, ...places) => ({
  type: 'cryptographic-asset',
  name,
  cryptoProperties,
  evidence: {
    occurrences: places.map(([location, line, additionalContext]) => ({
      location,
      line,
      additionalContext,
    })),
  },
});
export const algorithm = (name, primitive, extra, ...places) =>
  cryptoAsset(
    name,
    {
      assetType: 'algorithm',
      algorithmProperties: { primitive, ...extra },
    },
    ...places,
  );
export const tlsProtocol = (version, ...places) =>
  cryptoAsset(
    `TLSv${version}`,
    { assetType: 'protocol', protocolProperties: { type: 'tls', version } },
    ...places,
  );
export const certificate = (name, notValidAfter, ...places) =>
  cryptoAsset(
    name,
    {
      assetType: 'certificate',
      certificateProperties: { notValidAfter },
    },
    ...places,
  );
export const bom = components =>
  `${JSON.stringify(
    {
      bomFormat: 'CycloneDX',
      specVersion: '1.6',
      metadata: { timestamp: '2026-12-14T09:00:00Z' },
      components,
    },
    null,
    2,
  )}\n`;

const gcm = (place, ...more) =>
  algorithm(
    'AES-256-GCM',
    'ae',
    { mode: 'gcm', parameterSetIdentifier: '256' },
    place,
    ...more,
  );
const rsa = (...places) =>
  algorithm(
    'RSA-2048',
    'signature',
    { parameterSetIdentifier: '2048', nistQuantumSecurityLevel: 0 },
    ...places,
  );

/** One entry for each CBOM: the demo repository, the path in it, and the file's text. */
export const DEMO_CBOMS = [
  // a clean one: nothing to fix
  [
    'picking-api',
    'cbom.json',
    [
      gcm(['src/store/slots.ts', 31, 'encrypt the pick list at rest']),
      algorithm('SHA-256', 'hash', {}, ['src/pick/checksum.ts', 9]),
      algorithm('HMAC-SHA256', 'mac', {}, ['src/scanner/verify.ts', 22]),
      tlsProtocol('1.3', ['deploy/ingress.yaml', 12]),
    ],
  ],
  // a signature that a quantum computer breaks, and a certificate that expires soon
  [
    'shipping-api',
    'cbom.json',
    [
      rsa(
        ['src/labels/sign.ts', 44, 'sign shipping labels'],
        ['src/labels/keys.ts', 8],
      ),
      algorithm('SHA-256', 'hash', {}, ['src/labels/sign.ts', 47]),
      tlsProtocol('1.2', ['deploy/ingress.yaml', 10]),
      certificate('carrier-gateway.acme.example', '2027-01-09T00:00:00Z', [
        'deploy/carrier.yaml',
        19,
      ]),
    ],
  ],
  // a legacy checksum, and a hybrid key exchange that is ahead of most services
  [
    'order-service',
    'cbom.json',
    [
      algorithm('SHA-1', 'hash', {}, ['src/outbox/dedupe.ts', 15]),
      algorithm('ML-KEM-768', 'kem', { nistQuantumSecurityLevel: 3 }, [
        'deploy/mesh.yaml',
        27,
        'hybrid key exchange between services',
      ]),
      algorithm('X25519', 'key-agree', { curve: 'x25519' }, [
        'deploy/mesh.yaml',
        26,
      ]),
      gcm(['src/outbox/payload.ts', 52]),
      tlsProtocol('1.3', ['deploy/mesh.yaml', 14]),
    ],
  ],
  // one monorepo, one CBOM for each of its components
  [
    'warehouse-monorepo',
    'apps/label-printer/cbom.json',
    [
      algorithm('MD5', 'hash', {}, ['apps/label-printer/src/spool.ts', 61]),
      algorithm('3DES', 'block-cipher', {}, [
        'apps/label-printer/src/driver/legacy.ts',
        18,
        'talks to an old printer firmware',
      ]),
      gcm(['apps/label-printer/src/config.ts', 40]),
      tlsProtocol('1.2', ['apps/label-printer/deploy/printer.yaml', 7]),
    ],
  ],
  [
    'finance-monorepo',
    'services/ledger/cbom.json',
    [
      rsa(['services/ledger/src/sign.ts', 33, 'sign each journal batch']),
      algorithm('ECDSA-P256', 'signature', { curve: 'P-256' }, [
        'services/ledger/src/export.ts',
        71,
      ]),
      gcm(['services/ledger/src/store.ts', 90, 'encrypt account numbers']),
      algorithm('SHA-384', 'hash', {}, ['services/ledger/src/store.ts', 94]),
      tlsProtocol('1.3', ['services/ledger/deploy/ingress.yaml', 9]),
    ],
  ],
  [
    'finance-monorepo',
    'services/invoicing/cbom.json',
    [
      algorithm('SHA-256', 'hash', {}, ['services/invoicing/src/pdf.ts', 27]),
      algorithm('HMAC-SHA256', 'mac', {}, [
        'services/invoicing/src/webhooks.ts',
        14,
      ]),
      tlsProtocol('1.1', ['services/invoicing/deploy/ingress.yaml', 6]),
      tlsProtocol('1.2', ['services/invoicing/deploy/ingress.yaml', 16]),
    ],
  ],
  [
    'finance-monorepo',
    'services/reporting/cbom.json',
    [
      gcm(['services/reporting/src/cache.ts', 38]),
      algorithm('Ed25519', 'signature', {}, [
        'services/reporting/src/sign.ts',
        20,
        'sign the monthly report',
      ]),
      algorithm('house-cipher', 'block-cipher', {}, [
        'services/reporting/src/legacy/mask.ts',
        3,
      ]),
      certificate('reports.acme.example', '2028-03-01T00:00:00Z', [
        'services/reporting/deploy/ingress.yaml',
        24,
      ]),
    ],
  ],
  // a vendor system with no repository of its own: the CBOM the vendor supplied, kept with the central decisions
  [
    'architecture',
    'cboms/legacy-erp.json',
    [
      algorithm('RC4', 'stream-cipher', {}, [
        'vendor-report-2026-q3.pdf',
        12,
        'session cookies',
      ]),
      algorithm('SHA-1', 'hash', {}, ['vendor-report-2026-q3.pdf', 12]),
      tlsProtocol('1.0', ['vendor-report-2026-q3.pdf', 14]),
      rsa(['vendor-report-2026-q3.pdf', 15, 'licence signature']),
    ],
  ],
].map(([repo, path, assets]) => ({ repo, path, text: bom(assets) }));

/** The CBOM files to write into one demo repository, by path. */
export const cbomFiles = repo =>
  Object.fromEntries(
    DEMO_CBOMS.filter(c => c.repo === repo).map(c => [c.path, c.text]),
  );
