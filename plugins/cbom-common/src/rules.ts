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

import { z } from 'zod';
import type { CryptoAsset } from './parse';

/** A status an asset can have. A lower `rank` is worse and is listed first. @public */
export interface AssetStatusDefinition {
  id: string;
  label: string;
  rank: number;
}

/** The built-in statuses; configuration can replace them. @public */
export const DEFAULT_STATUSES: AssetStatusDefinition[] = [
  { id: 'deprecated', label: 'Deprecated', rank: 1 },
  { id: 'quantum-vulnerable', label: 'Quantum-vulnerable', rank: 2 },
  { id: 'not-assessed', label: 'Not assessed', rank: 3 },
  { id: 'acceptable', label: 'Acceptable', rank: 4 },
];

/** One rule: the assets it matches get its status. Every condition it names must hold. @public */
export const ruleSchema = z
  .object({
    status: z.string().min(1),
    names: z.array(z.string().min(1)).optional(),
    assetTypes: z
      .array(z.enum(['algorithm', 'certificate', 'protocol', 'key', 'other']))
      .optional(),
    primitives: z.array(z.string().min(1)).optional(),
    modes: z.array(z.string().min(1)).optional(),
    /** the asset's NIST quantum security level is at most this */
    maxQuantumLevel: z.number().int().nonnegative().optional(),
    /** the asset's version is lower than this */
    versionBelow: z.string().min(1).optional(),
  })
  .strict();

/** A status rule. @public */
export type AssetRule = z.infer<typeof ruleSchema>;

/** The built-in rules, worst first; configuration can replace them (CBOM-RULE-3). @public */
export const DEFAULT_RULES: AssetRule[] = [
  {
    status: 'deprecated',
    names: [
      'MD2',
      'MD4',
      'MD5',
      'SHA1',
      'SHA-1',
      'DES',
      '3DES',
      'TripleDES',
      'RC2',
      'RC4',
    ],
  },
  { status: 'deprecated', modes: ['ecb'] },
  { status: 'deprecated', names: ['SSL'], assetTypes: ['protocol'] },
  {
    status: 'deprecated',
    names: ['TLS', 'DTLS'],
    assetTypes: ['protocol'],
    versionBelow: '1.2',
  },
  {
    status: 'quantum-vulnerable',
    names: [
      'RSA',
      'RSASSA',
      'RSAES',
      'DSA',
      'ECDSA',
      'DH',
      'DHE',
      'ECDH',
      'ECDHE',
      'ECIES',
      'ElGamal',
      'Ed25519',
      'Ed448',
      'EdDSA',
      'X25519',
      'X448',
      // the names certificates and tokens use for the same algorithms
      'RSAEncryption',
      'id-RSASSA-PSS',
      'ecPublicKey',
      'id-ecPublicKey',
      'RS256',
      'RS384',
      'RS512',
      'PS256',
      'PS384',
      'PS512',
      'ES256',
      'ES384',
      'ES512',
    ],
  },
  {
    status: 'quantum-vulnerable',
    primitives: ['signature', 'key-agree', 'pke', 'kem'],
    maxQuantumLevel: 0,
  },
  {
    status: 'acceptable',
    names: [
      'AES',
      'ChaCha20',
      'SHA-256',
      'SHA256',
      'SHA-384',
      'SHA384',
      'SHA-512',
      'SHA512',
      'SHA3',
      'HMAC',
      'ML-KEM',
      'ML-DSA',
      'SLH-DSA',
      'TLS',
      'DTLS',
    ],
  },
];

/** The parts of a composite name such as `SHA256withRSA`. */
const partsOf = (name: string) =>
  name
    .toUpperCase()
    .split(/WITH|[_+]/)
    .filter(Boolean);

/**
 * A part matches a name when what follows the name is not more of the same word: nothing, punctuation, a version
 * (`TLSV1.2`), or a size after a name that ends in a letter (`RSA2048`).
 */
function namesPart(part: string, name: string): boolean {
  if (!part.startsWith(name)) return false;
  const rest = part.slice(name.length);
  return (
    !/^[A-Z0-9]/.test(rest) ||
    /^V\d/.test(rest) ||
    (/[A-Z]$/.test(name) && /^\d/.test(rest))
  );
}

/** The version an asset states, else the one its name ends with, such as `TLSv1.1`. */
const versionOf = (asset: CryptoAsset) =>
  asset.version ?? /(?:v| )(\d+(?:\.\d+)*)$/i.exec(asset.name)?.[1];

/** True when version `a` is lower than `b`, comparing number by number. */
function below(a: string, b: string): boolean {
  const left = a.split('.').map(Number);
  const right = b.split('.').map(Number);
  for (let i = 0; i < right.length; i++) {
    const x = left[i] ?? 0;
    if (x !== right[i]) return x < right[i];
  }
  return false;
}

const oneOf = (wanted: string[], value: string | undefined) =>
  wanted.some(w => w.toLowerCase() === value?.toLowerCase());

function matches(asset: CryptoAsset, rule: AssetRule): boolean {
  const { names, assetTypes, primitives, modes } = rule;
  if (assetTypes && !assetTypes.includes(asset.type)) return false;
  if (primitives && !oneOf(primitives, asset.primitive)) return false;
  if (modes && !oneOf(modes, asset.mode)) return false;
  if (
    rule.maxQuantumLevel !== undefined &&
    !(
      asset.quantumLevel !== undefined &&
      asset.quantumLevel <= rule.maxQuantumLevel
    )
  )
    return false;
  if (rule.versionBelow) {
    const version = versionOf(asset);
    if (!version || !below(version, rule.versionBelow)) return false;
  }
  if (!names) return true;
  const parts = partsOf(asset.name);
  return names.some(n => parts.some(p => namesPart(p, n.toUpperCase())));
}

/** The status of an asset: that of the first rule matching it, else `not-assessed` (CBOM-RULE-1). @public */
export function assetStatus(
  asset: CryptoAsset,
  rules: AssetRule[] = DEFAULT_RULES,
): string {
  return rules.find(r => matches(asset, r))?.status ?? 'not-assessed';
}
