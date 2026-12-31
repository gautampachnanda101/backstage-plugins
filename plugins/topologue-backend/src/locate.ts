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
  LOCATION_ANNOTATION,
  resolveWithin,
} from '@gpachnanda/plugin-topologue-common';

const SOURCE_ANNOTATION = 'backstage.io/source-location';
const MANIFEST = 'manifest.json';

/** Where an export is looked for when nothing says otherwise (TOPO-FIND-1). */
const DEFAULT_MANIFEST_PATH = `architecture/${MANIFEST}`;

/** The entity's source location as a folder address, or `undefined` when it has none that is an address (TOPO-FIND-4). */
export function sourceBase(entity: Entity): string | undefined {
  const source = entity.metadata.annotations?.[SOURCE_ANNOTATION]?.replace(
    /^url:/,
    '',
  );
  if (!source) return undefined;
  try {
    return new URL(source.endsWith('/') ? source : `${source}/`).href;
  } catch {
    return undefined;
  }
}

/** An address that names a folder gets the manifest's name added; one that names the manifest is left as it is. */
function asManifest(url: URL): string {
  if (!url.pathname.endsWith('.json')) {
    url.pathname = `${url.pathname.replace(/\/?$/, '/')}${MANIFEST}`;
  }
  return url.href;
}

/**
 * The addresses to try for an entity's manifest, in order, each once: the one remembered from the last success, the
 * `topologue.dev/location` annotation, then the default below the source location. A relative annotation that would
 * leave the source location is not used (TOPO-FIND-1, TOPO-FIND-3).
 */
export function manifestCandidates(
  entity: Entity,
  remembered?: string,
): string[] {
  const base = sourceBase(entity);
  const named = entity.metadata.annotations?.[LOCATION_ANNOTATION];
  const found: string[] = remembered ? [remembered] : [];
  try {
    if (named?.includes('://')) found.push(asManifest(new URL(named)));
    else if (named && base) {
      const url = new URL(named, base);
      if (url.href.startsWith(base)) found.push(asManifest(url));
    }
  } catch {
    // an annotation that is not an address is passed over
  }
  if (base) found.push(new URL(DEFAULT_MANIFEST_PATH, base).href);
  return [...new Set(found)];
}

/** The folder a manifest is in, as an address without query or fragment. */
export function manifestFolder(manifestUrl: string): string {
  const url = new URL(manifestUrl);
  url.search = '';
  url.hash = '';
  url.pathname = url.pathname.slice(0, url.pathname.lastIndexOf('/') + 1);
  return url.href;
}

const encode = (path: string): string =>
  path
    .split('/')
    .map(part =>
      part === '..' || part === '.' ? part : encodeURIComponent(part),
    )
    .join('/');

/** The address of a file that the manifest lists, or `undefined` if the path would leave the export folder (TOPO-FILE-1). */
export function pictureUrl(
  manifestUrl: string,
  path: string,
): string | undefined {
  const parts = path.split('/');
  if (parts.some(part => part === '' || part === '.' || part === '..')) {
    return undefined;
  }
  return manifestFolder(manifestUrl) + parts.map(encodeURIComponent).join('/');
}

/**
 * The address of a source file named in a manifest. Its path is from the workspace folder, which is `root` from the
 * manifest's folder. Gives `undefined` when the manifest is not below the source location, or the file would leave it
 * (TOPO-STALE-1, TOPO-STALE-2).
 */
export function sourceFileUrl(
  manifestUrl: string,
  base: string,
  root: string,
  path: string,
): string | undefined {
  const folder = manifestFolder(manifestUrl);
  if (!folder.startsWith(base)) return undefined;
  const workspace = resolveWithin(folder.slice(base.length), encode(root));
  const file =
    workspace === undefined
      ? undefined
      : resolveWithin(workspace, encode(path));
  return file === undefined ? undefined : base + file;
}
