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
  /** an asset with this status wants a decision (CBOM-RULE-5) */
  flagged?: boolean;
}

/** The built-in statuses; configuration can replace them. @public */
export const DEFAULT_STATUSES: AssetStatusDefinition[] = [
  { id: 'deprecated', label: 'Deprecated', rank: 1, flagged: true },
  {
    id: 'quantum-vulnerable',
    label: 'Quantum-vulnerable',
    rank: 2,
    flagged: true,
  },
  { id: 'not-assessed', label: 'Not assessed', rank: 3 },
  { id: 'acceptable', label: 'Acceptable', rank: 4 },
];

/** One rule: the assets it matches get its status. Every condition it names must hold. @public */
export const ruleSchema = z
  .object({
    status: z.string().min(1),
    /** names the rule, so that a finding can be traced to it */
    id: z.string().min(1).optional(),
    /** why an asset it matches has this status */
    why: z.string().min(1).optional(),
    /** what to use instead */
    replacement: z.string().min(1).optional(),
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
    id: 'broken-hash-or-cipher',
    why: 'It is broken or withdrawn',
    replacement: 'SHA-256 or SHA-3 for hashing, AES-256-GCM for encryption',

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
  {
    status: 'deprecated',
    id: 'ecb-mode',
    why: 'ECB mode shows patterns in the data it encrypts',
    replacement: 'An authenticated mode such as GCM',
    modes: ['ecb'],
  },
  {
    status: 'deprecated',
    id: 'ssl',
    why: 'Every version of SSL is broken',
    replacement: 'TLS 1.3',
    names: ['SSL'],
    assetTypes: ['protocol'],
  },
  {
    status: 'deprecated',
    id: 'old-tls',
    why: 'TLS below 1.2 is deprecated (RFC 8996)',
    replacement: 'TLS 1.3',

    names: ['TLS', 'DTLS'],
    assetTypes: ['protocol'],
    versionBelow: '1.2',
  },
  {
    status: 'quantum-vulnerable',
    id: 'shor-public-key',
    why: "A large quantum computer breaks it with Shor's algorithm",
    replacement:
      'ML-DSA (FIPS 204) or ML-KEM (FIPS 203), or a hybrid while clients move',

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
    id: 'quantum-level-0',
    why: 'The CBOM gives it no quantum security',
    replacement: 'ML-DSA (FIPS 204) or ML-KEM (FIPS 203)',

    primitives: ['signature', 'key-agree', 'pke', 'kem'],
    maxQuantumLevel: 0,
  },
  {
    status: 'acceptable',
    id: 'approved',
    why: 'It is a current algorithm or protocol',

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
  asset.version ?? /[v ](\d+(?:\.\d+)*)$/i.exec(asset.name)?.[1];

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

/** True when one of the names is a part of the asset's name (CBOM-RULE-2). @public */
export function matchesName(name: string, names: string[]): boolean {
  const parts = partsOf(name);
  return names.some(n => parts.some(p => namesPart(p, n.toUpperCase())));
}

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
  return !names || matchesName(asset.name, names);
}

/** An asset's status and, from the rule that gave it, the reason and the replacement (CBOM-RULE-4). @public */
export interface Judgement {
  status: string;
  rule?: string;
  why?: string;
  replacement?: string;
}

/** Judges an asset by the first rule that matches it. @public */
export function judge(asset: CryptoAsset, rules: AssetRule[]): Judgement {
  const found = rules.find(r => matches(asset, r));
  if (!found) return { status: 'not-assessed' };
  const { status, id, why, replacement } = found;
  return {
    status,
    ...(id && { rule: id }),
    ...(why && { why }),
    ...(replacement && { replacement }),
  };
}

/** The status of an asset: that of the first rule matching it, else `not-assessed` (CBOM-RULE-1). @public */
export function assetStatus(
  asset: CryptoAsset,
  rules: AssetRule[] = DEFAULT_RULES,
): string {
  return judge(asset, rules).status;
}
