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
import {
  manifestCandidates,
  manifestFolder,
  pictureUrl,
  sourceBase,
  sourceFileUrl,
} from './locate';

const entity = (annotations: Record<string, string> = {}): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Component',
  metadata: { name: 'shop', annotations },
});
const SRC = 'backstage.io/source-location';
const LOC = 'topologue.dev/location';
const base = 'https://git.example/acme/shop/tree/main/';

describe('manifestCandidates', () => {
  it('T-TOPO-FIND-1 tries what was remembered, the annotation, then the default, once each', () => {
    const e = entity({ [SRC]: `url:${base}`, [LOC]: 'docs/arch' });
    expect(manifestCandidates(e, `${base}old/manifest.json`)).toEqual([
      `${base}old/manifest.json`,
      `${base}docs/arch/manifest.json`,
      `${base}architecture/manifest.json`,
    ]);
    // the same address twice is tried once
    expect(
      manifestCandidates(
        entity({ [SRC]: base }),
        `${base}architecture/manifest.json`,
      ),
    ).toEqual([`${base}architecture/manifest.json`]);
  });

  it('T-TOPO-FIND-1 takes the annotation as a folder or as the manifest itself, relative or absolute', () => {
    const at = (loc: string) =>
      manifestCandidates(entity({ [SRC]: base, [LOC]: loc }))[0];
    expect(at('out/manifest.json')).toBe(`${base}out/manifest.json`);
    expect(at('out/')).toBe(`${base}out/manifest.json`);
    expect(at('https://ci.example/a/b')).toBe(
      'https://ci.example/a/b/manifest.json',
    );
    expect(at('https://ci.example/a/b/manifest.json')).toBe(
      'https://ci.example/a/b/manifest.json',
    );
    // an absolute annotation needs no source location
    expect(
      manifestCandidates(entity({ [LOC]: 'https://ci.example/a' })),
    ).toEqual(['https://ci.example/a/manifest.json']);
  });

  it('T-TOPO-FIND-3 refuses a relative path that leaves the source location, and a source that is not an address', () => {
    expect(
      manifestCandidates(entity({ [SRC]: base, [LOC]: '../other' })),
    ).toEqual([`${base}architecture/manifest.json`]);
    expect(
      manifestCandidates(entity({ [SRC]: base, [LOC]: '/other' })),
    ).toEqual([`${base}architecture/manifest.json`]);
    expect(manifestCandidates(entity({ [SRC]: 'url:not a url' }))).toEqual([]);
    expect(manifestCandidates(entity())).toEqual([]);
  });
});

describe('sourceBase', () => {
  it('T-TOPO-FIND-4 gives the source location as a folder address, and nothing when there is none', () => {
    expect(sourceBase(entity({ [SRC]: `url:${base}` }))).toBe(base);
    expect(sourceBase(entity({ [SRC]: base.slice(0, -1) }))).toBe(base);
    expect(sourceBase(entity({ [SRC]: 'url:not a url' }))).toBeUndefined();
    expect(sourceBase(entity())).toBeUndefined();
  });
});

describe('manifestFolder and pictureUrl', () => {
  it('T-TOPO-FILE-1 puts a picture beside its manifest, and never outside that folder', () => {
    const manifest = `${base}architecture/manifest.json?token=SECRET`;
    expect(manifestFolder(manifest)).toBe(`${base}architecture/`);
    expect(pictureUrl(manifest, 'svg/context shop.svg')).toBe(
      `${base}architecture/svg/context%20shop.svg`,
    );
    expect(pictureUrl(manifest, '../x.svg')).toBeUndefined();
  });
});

describe('sourceFileUrl', () => {
  const manifest = `${base}architecture/manifest.json`;
  it('T-TOPO-STALE-1 finds a source file from the manifest by root and path', () => {
    expect(sourceFileUrl(manifest, base, '..', 'workspace.topo')).toBe(
      `${base}workspace.topo`,
    );
    expect(sourceFileUrl(manifest, base, '..', 'sub dir/a.topo')).toBe(
      `${base}sub%20dir/a.topo`,
    );
    expect(sourceFileUrl(manifest, base, '.', 'x.topo')).toBe(
      `${base}architecture/x.topo`,
    );
    expect(
      sourceFileUrl(manifest, base, '..', '../shared/ledger.topo'),
    ).toBeUndefined();
  });

  it('T-TOPO-STALE-2 gives nothing when the manifest is not below the source location, or the root leaves it', () => {
    expect(
      sourceFileUrl('https://ci.example/x/manifest.json', base, '..', 'a.topo'),
    ).toBeUndefined();
    expect(sourceFileUrl(manifest, base, '../..', 'a.topo')).toBeUndefined();
  });
});
