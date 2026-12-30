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

import { parseManifest } from './manifest';
import { SHOP_MANIFEST_JSON } from './testFixtures';

const real = () => JSON.parse(SHOP_MANIFEST_JSON);
const hex = 'a'.repeat(64);

describe('parseManifest', () => {
  it('T-TOPO-MAN-1 reads the manifest topo export writes', () => {
    const result = parseManifest(real());
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('unreachable');
    expect(result.manifest.workspace).toEqual({
      id: 'shop',
      uuid: '3f2b8c1e-5d4a-4e6b-9c7d-1a2b3c4d5e6f',
      title: 'Shop',
    });
    expect(result.manifest.tool).toEqual({ name: 'topo', version: '0.1.0' });
    expect(result.manifest.formats).toEqual(['svg']);
    expect(result.manifest.source.root).toBe('..');
    expect(result.manifest.source.files).toHaveLength(1);
    expect(result.manifest.files.map(f => f.path)).toContain(
      'container-shop.svg',
    );
  });

  it('T-TOPO-MAN-1 calls another version unsupported, and anything else invalid, without repeating the document', () => {
    expect(
      parseManifest({ ...real(), schema: 'topologue-manifest/2' }),
    ).toEqual({ ok: false, state: 'unsupported' });
    for (const bad of [
      null,
      'text',
      7,
      [],
      {},
      { schema: 7 },
      { schema: 'other/1' },
    ]) {
      expect(parseManifest(bad)).toEqual({ ok: false, state: 'invalid' });
    }
    const secret = {
      ...real(),
      workspace: { id: 'SECRET-VALUE', uuid: 'nope', title: 1 },
    };
    expect(JSON.stringify(parseManifest(secret))).not.toContain('SECRET-VALUE');
  });

  it('T-TOPO-MAN-2 reads a workspace with no uuid as having none', () => {
    const m = real();
    m.workspace.uuid = null;
    const result = parseManifest(m);
    expect(result.ok && result.manifest.workspace.uuid).toBeUndefined();
  });

  it('T-TOPO-MAN-2 refuses each way of breaking the limits', () => {
    const mutate = (change: (m: any) => void) => {
      const m = real();
      change(m);
      return parseManifest(m);
    };
    const bad = [
      (m: any) => (m.files[0].path = '/etc/passwd'),
      (m: any) => (m.files[0].path = '../out.svg'),
      (m: any) => (m.files[0].path = 'a/../../b.svg'),
      (m: any) => (m.files[0].path = 'a\\b.svg'),
      (m: any) => (m.files[0].path = ''),
      (m: any) => (m.source.files[0].path = '/abs.topo'),
      (m: any) => (m.source.files[0].path = 'a\\b.topo'),
      (m: any) => (m.source.root = '/abs'),
      (m: any) => (m.source.root = 'a\\b'),
      (m: any) => (m.files[0].sha256 = 'xyz'),
      (m: any) => (m.files[0].sha256 = 'A'.repeat(64)),
      (m: any) => (m.source.sha256 = hex.slice(1)),
      (m: any) => (m.workspace.uuid = 'not-a-uuid'),
      (m: any) =>
        (m.files = Array.from({ length: 2001 }, () => ({
          format: 'svg',
          path: 'a.svg',
          sha256: hex,
        }))),
      (m: any) =>
        (m.source.files = Array.from({ length: 2001 }, () => ({
          path: 'a.topo',
          sha256: hex,
        }))),
    ];
    for (const change of bad) {
      expect(mutate(change)).toEqual({ ok: false, state: 'invalid' });
    }
  });

  it('T-TOPO-MAN-2 lets a source path begin with .. because a workspace can import from beside it', () => {
    const m = real();
    m.source.files[0].path = '../other/ledger.topo';
    expect(parseManifest(m).ok).toBe(true);
  });

  it('T-TOPO-MAN-3 keeps only the named fields, and cuts long text at 200 characters', () => {
    const m = real();
    m.extra = 'x';
    m.workspace.title = 't'.repeat(500);
    m.tool.version = 'v'.repeat(500);
    const result = parseManifest(m);
    if (!result.ok) throw new Error('unreachable');
    expect(result.manifest.workspace.title).toHaveLength(200);
    expect(result.manifest.tool.version).toHaveLength(200);
    expect(Object.keys(result.manifest).sort()).toEqual([
      'files',
      'formats',
      'source',
      'tool',
      'workspace',
    ]);
  });
});
