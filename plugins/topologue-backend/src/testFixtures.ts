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

import type { Entity } from '@backstage/catalog-model';
import { createHash } from 'node:crypto';

export const UUID = '3f2b8c1e-5d4a-4e6b-9c7d-1a2b3c4d5e6f';
export const OTHER_UUID = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
export const BASE = 'https://git.example/acme/shop/tree/main/';
export const SOURCE_TEXT = 'workspace shop "Shop"\n';
export const PICTURE = [
  '<svg xmlns="http://www.w3.org/2000/svg"><title>Container: Shop</title>',
  '<script>alert(1)</script>',
  '<g data-id="n0" data-path="shop.web"><title>Web. container</title><rect/></g>',
  '<g data-id="n1" data-path="shop.db"><title>Db. datastore</title><rect/></g>',
  '<g data-from="n0" data-to="n1"><title>Web to Db: reads</title></g></svg>',
].join('');

export const sha256 = (text: string | Buffer) =>
  createHash('sha256').update(text).digest('hex');

export interface Served {
  text?: string;
  etag?: string;
  error?: Error;
}

/** A manifest as `topo export` writes it, for a workspace at the root of the source with the pictures below `architecture`. */
export function manifestText(
  over: {
    uuid?: string | null;
    picture?: string;
    source?: string;
    schema?: string;
  } = {},
): string {
  const sourceSha = sha256(over.source ?? SOURCE_TEXT);
  return JSON.stringify({
    schema: over.schema ?? 'topologue-manifest/1',
    workspace: {
      id: 'shop',
      uuid: over.uuid === undefined ? UUID : over.uuid,
      title: 'Shop',
    },
    tool: { name: 'topo', version: '0.1.0' },
    formats: ['svg', 'markdown'],
    source: {
      root: '..',
      files: [{ path: 'workspace.topo', sha256: sourceSha }],
      sha256: sha256(`workspace.topo\n${sourceSha}\n`),
    },
    files: [
      {
        format: 'svg',
        path: 'container-shop.svg',
        sha256: sha256(over.picture ?? PICTURE),
      },
      {
        format: 'markdown',
        path: 'architecture.md',
        sha256: sha256('# Shop\n'),
      },
    ],
  });
}

/** What the source host serves for a shop whose export is below `architecture`. */
export function shopFiles(
  folder = 'architecture/',
  over: Parameters<typeof manifestText>[0] = {},
): Record<string, Served> {
  return {
    [`${BASE}${folder}manifest.json`]: { text: manifestText(over), etag: 'e1' },
    [`${BASE}${folder}container-shop.svg`]: { text: over?.picture ?? PICTURE },
    [`${BASE}${folder}architecture.md`]: { text: '# Shop\n' },
    [`${BASE}workspace.topo`]: { text: over?.source ?? SOURCE_TEXT },
  };
}

export const entity = (
  name = 'shop',
  annotations: Record<string, string | null> = {},
): Entity => {
  const given = {
    'backstage.io/source-location': `url:${BASE}`,
    'topologue.dev/workspace': UUID,
    ...annotations,
  };
  return {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Component',
    metadata: {
      name,
      namespace: 'default',
      annotations: Object.fromEntries(
        Object.entries(given).filter(([, v]) => v !== null),
      ) as Record<string, string>,
    },
  };
};
