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

/** What kind of cryptographic asset it is. @public */
export type CryptoAssetType =
  | 'algorithm'
  | 'certificate'
  | 'protocol'
  | 'key'
  | 'other';

/** One cryptographic asset of a CBOM. Key material is never part of it. @public */
export interface CryptoAsset {
  id: string;
  name: string;
  type: CryptoAssetType;
  primitive?: string;
  parameterSet?: string;
  mode?: string;
  curve?: string;
  /** NIST quantum security level; 0 means none of its categories are met */
  quantumLevel?: number;
  /** of a protocol */
  version?: string;
  /** of a certificate, as written in the CBOM */
  expires?: string;
  locations: { path: string; line?: number; use?: string }[];
}

/** A read CBOM. @public */
export interface Cbom {
  specVersion?: string;
  assets: CryptoAsset[];
  /** when the document says it was made */
  scannedAt?: string;
  /** true when the document held more assets than are kept */
  truncated: boolean;
}

/** The most that is kept of one CBOM. @public */
export const CBOM_LIMITS = { assets: 5000, locations: 20, text: 200 } as const;

const TYPES: Record<string, CryptoAssetType> = {
  algorithm: 'algorithm',
  certificate: 'certificate',
  protocol: 'protocol',
  'related-crypto-material': 'key',
};

// a field of the wrong kind is left out, so one odd entry does not lose the whole document
const text = z
  .string()
  .transform(s => s.slice(0, CBOM_LIMITS.text))
  .optional()
  .catch(undefined);
const count = z.number().int().nonnegative().optional().catch(undefined);
const part = <T extends z.ZodRawShape>(shape: T) =>
  z.object(shape).optional().catch(undefined);

// zod keeps only the fields named here, so a key's value is never read into an asset
const component = z.object({
  type: text,
  name: text,
  'bom-ref': text,
  cryptoProperties: part({
    assetType: text,
    algorithmProperties: part({
      primitive: text,
      parameterSetIdentifier: text,
      mode: text,
      curve: text,
      nistQuantumSecurityLevel: count,
    }),
    certificateProperties: part({ notValidAfter: text }),
    protocolProperties: part({ version: text }),
  }),
  evidence: part({ occurrences: z.array(z.unknown()).optional() }),
  components: z.array(z.unknown()).optional().catch(undefined),
});

const occurrence = z.object({
  location: text,
  line: count,
  additionalContext: text,
});

const document = z.object({
  bomFormat: z.literal('CycloneDX'),
  specVersion: text,
  components: z.array(z.unknown()).optional(),
  metadata: part({ timestamp: text }),
});

/** Drops the fields that have no value. */
const defined = <T extends object>(value: T) =>
  Object.fromEntries(
    Object.entries(value).filter(([, v]) => v !== undefined),
  ) as T;

function toAsset(c: z.infer<typeof component>, index: number): CryptoAsset {
  const crypto = c.cryptoProperties;
  const algorithm = crypto?.algorithmProperties;
  const locations = (c.evidence?.occurrences ?? [])
    .slice(0, CBOM_LIMITS.locations)
    .flatMap(o => {
      const { location, line, additionalContext } = occurrence
        .catch({})
        .parse(o) as z.infer<typeof occurrence>;
      return location
        ? [defined({ path: location, line, use: additionalContext })]
        : [];
    });
  return defined({
    id: c['bom-ref'] ?? `asset-${index + 1}`,
    name: c.name ?? 'unnamed',
    type: TYPES[crypto?.assetType ?? ''] ?? 'other',
    primitive: algorithm?.primitive,
    parameterSet: algorithm?.parameterSetIdentifier,
    mode: algorithm?.mode,
    curve: algorithm?.curve,
    quantumLevel: algorithm?.nistQuantumSecurityLevel,
    version: crypto?.protocolProperties?.version,
    expires: crypto?.certificateProperties?.notValidAfter,
    locations,
  });
}

/** Reads the cryptographic assets of a CycloneDX JSON document (CBOM-READ-1). @public */
export function parseCbom(input: unknown): Cbom {
  const read = document.safeParse(input);
  if (!read.success) throw new Error('not a CycloneDX JSON document');
  const assets: CryptoAsset[] = [];
  let truncated = false;
  // a queue rather than recursion, so deep nesting cannot overflow the stack
  const queue: unknown[] = [...(read.data.components ?? [])];
  for (let at = 0; at < queue.length && !truncated; at++) {
    const parsed = component.safeParse(queue[at]);
    if (!parsed.success) continue;
    for (const child of parsed.data.components ?? []) queue.push(child);
    if (parsed.data.type !== 'cryptographic-asset') continue;
    if (assets.length === CBOM_LIMITS.assets) truncated = true;
    else assets.push(toAsset(parsed.data, assets.length));
  }
  return defined({
    specVersion: read.data.specVersion,
    assets,
    truncated,
    scannedAt: read.data.metadata?.timestamp,
  });
}
