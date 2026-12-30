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

import { createHash } from 'crypto';
import { parseManifest } from './manifest';
import {
  normaliseSource,
  resolveWithin,
  sourceHashInput,
  sourceState,
} from './stale';
import { SHOP_MANIFEST_JSON, SHOP_SOURCE } from './testFixtures';

const sha256 = (text: string) =>
  createHash('sha256').update(text).digest('hex');
const manifest = () => {
  const result = parseManifest(JSON.parse(SHOP_MANIFEST_JSON));
  if (!result.ok) throw new Error('fixture is not a manifest');
  return result.manifest;
};

describe('the source hash', () => {
  it('T-TOPO-STALE-1 is the hash topo writes, whatever order the files come in', () => {
    const { source } = manifest();
    expect(sha256(sourceHashInput(source.files))).toBe(source.sha256);
    const files = [
      { path: 'b.topo', sha256: 'b'.repeat(64) },
      { path: 'B.topo', sha256: 'c'.repeat(64) },
      { path: 'a.topo', sha256: 'a'.repeat(64) },
    ];
    expect(sourceHashInput(files)).toBe(sourceHashInput([...files].reverse()));
    // by code unit, not by locale: a capital sorts before a small letter
    expect(sourceHashInput(files).split('\n')[0]).toBe('B.topo');
  });

  it('T-TOPO-STALE-1 reads line endings as LF, so a CRLF checkout gives the same hash', () => {
    const crlf = SHOP_SOURCE.replace(/\n/g, '\r\n');
    expect(crlf).not.toBe(SHOP_SOURCE);
    expect(sha256(normaliseSource(crlf))).toBe(
      manifest().source.files[0].sha256,
    );
  });
});

describe('resolveWithin', () => {
  it('T-TOPO-FIND-3 joins a relative path to a folder and refuses one that leaves the start', () => {
    expect(resolveWithin('architecture', '..')).toBe('');
    expect(resolveWithin('architecture', '../a/b.topo')).toBe('a/b.topo');
    expect(resolveWithin('', 'a/./b.topo')).toBe('a/b.topo');
    expect(resolveWithin('a/b', 'c//d')).toBe('a/b/c/d');
    expect(resolveWithin('architecture', '../..')).toBeUndefined();
    expect(resolveWithin('', '../x')).toBeUndefined();
    expect(resolveWithin('a', '../../x')).toBeUndefined();
  });
});

describe('sourceState', () => {
  const texts = (change: Record<string, string | undefined> = {}) => ({
    'workspace.topo': SHOP_SOURCE,
    ...change,
  });

  it('T-TOPO-STALE-2 says current when every file has the hash the manifest recorded', () => {
    expect(sourceState(manifest().source, texts(), sha256)).toBe('current');
  });

  it('T-TOPO-STALE-2 says out-of-date when a file changed', () => {
    expect(
      sourceState(
        manifest().source,
        texts({ 'workspace.topo': `${SHOP_SOURCE}\n// edit\n` }),
        sha256,
      ),
    ).toBe('out-of-date');
  });

  it('T-TOPO-STALE-2 says unknown, never out-of-date, when a file could not be fetched', () => {
    expect(
      sourceState(
        manifest().source,
        texts({ 'workspace.topo': undefined }),
        sha256,
      ),
    ).toBe('unknown');
    expect(sourceState(manifest().source, {}, sha256)).toBe('unknown');
  });

  it('T-TOPO-STALE-2 says unknown when the manifest does not agree with itself', () => {
    const source = { ...manifest().source, sha256: 'd'.repeat(64) };
    expect(sourceState(source, texts(), sha256)).toBe('unknown');
  });
});
