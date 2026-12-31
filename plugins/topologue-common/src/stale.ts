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

import type { TopologueManifest } from './manifest';

/** Whether an export still matches the source it was made from. @public */
export type SourceState = 'current' | 'out-of-date' | 'unknown';

/** A text with CRLF read as LF, as `topo` reads it before it hashes. @public */
export const normaliseSource = (text: string): string =>
  text.replace(/\r\n/g, '\n');

/**
 * The text `topo` hashes to get `source.sha256`: one `<path>\n<sha256>\n` pair per source file, sorted by path as
 * code units, so every machine gives the same order.
 * @public
 */
export function sourceHashInput(
  files: { path: string; sha256: string }[],
): string {
  return [...files]
    .sort((a, b) => Number(a.path > b.path) - Number(a.path < b.path))
    .map(f => `${f.path}\n${f.sha256}\n`)
    .join('');
}

/**
 * Joins a relative path to a folder, both inside one tree, and gives the result without `.` or `..`. Gives `undefined`
 * when the path would climb above the top of the tree (TOPO-FIND-3, TOPO-STALE-1).
 * @public
 */
export function resolveWithin(
  base: string,
  relative: string,
): string | undefined {
  const parts: string[] = [];
  for (const part of `${base}/${relative}`.split('/')) {
    if (part === '' || part === '.') continue;
    if (part !== '..') parts.push(part);
    else if (parts.pop() === undefined) return undefined;
  }
  return parts.join('/');
}

/**
 * Compares the source files' text with the hashes the manifest recorded (TOPO-STALE-1, TOPO-STALE-2). `texts` has each
 * file by its path in the manifest, or `undefined` for one that could not be fetched. Anything that cannot be shown is
 * `unknown`, never `out-of-date`.
 * @public
 */
export function sourceState(
  source: TopologueManifest['source'],
  texts: Record<string, string | undefined>,
  sha256: (text: string) => string,
): SourceState {
  if (sha256(sourceHashInput(source.files)) !== source.sha256) return 'unknown';
  let changed = false;
  for (const file of source.files) {
    const text = texts[file.path];
    if (text === undefined) return 'unknown';
    if (sha256(normaliseSource(text)) !== file.sha256) changed = true;
  }
  return changed ? 'out-of-date' : 'current';
}
