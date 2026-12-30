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

import { join } from 'node:path';
import { loadLibrary } from './loadLibrary';

const fixture = (name: string) => join(__dirname, '__fixtures__', name);

describe('loadLibrary', () => {
  it('gives nothing when the package is not installed (TOPO-CAT-6)', async () => {
    expect(
      await loadLibrary('@gpachnanda/not-installed-anywhere'),
    ).toBeUndefined();
  });

  it('gives nothing for a module that cannot draw', async () => {
    expect(await loadLibrary('node:os')).toBeUndefined();
  });

  it('gives a module that can draw', async () => {
    const library = await loadLibrary(fixture('works.cjs'));
    expect(library!.render('x').ok).toBe(true);
  });

  it('does not hide a module that is installed but broken', async () => {
    await expect(loadLibrary(fixture('broken.cjs'))).rejects.toThrow(
      'broken on load',
    );
  });
});
