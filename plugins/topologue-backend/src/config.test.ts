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

import { ConfigReader } from '@backstage/config';
import { topologueSettingsFromConfig } from './config';

describe('topologueSettingsFromConfig', () => {
  it('T-TOPO-COL-1 has defaults for everything', () => {
    expect(topologueSettingsFromConfig(new ConfigReader({}))).toEqual({
      schedule: {
        frequency: { minutes: 30 },
        timeout: { minutes: 10 },
        initialDelay: { seconds: 15 },
      },
      maxManifestBytes: 2097152,
      maxFileBytes: 5242880,
      sourceCacheSeconds: 300,
      maxEntities: 300,
      library: '@gpachnanda/topologue',
    });
  });

  it('T-TOPO-COL-1 takes what the configuration says', () => {
    const settings = topologueSettingsFromConfig(
      new ConfigReader({
        topologue: {
          schedule: { frequency: { hours: 1 }, timeout: { minutes: 5 } },
          maxManifestBytes: 10,
          maxFileBytes: 20,
          sourceCacheSeconds: 30,
          maxEntities: 40,
          library: '/opt/topo/index.js',
        },
      }),
    );
    expect(settings.schedule.frequency).toEqual({ hours: 1 });
    expect(settings.schedule.timeout).toEqual({ minutes: 5 });
    expect(settings.maxManifestBytes).toBe(10);
    expect(settings.maxFileBytes).toBe(20);
    expect(settings.sourceCacheSeconds).toBe(30);
    expect(settings.maxEntities).toBe(40);
    expect(settings.library).toBe('/opt/topo/index.js');
  });
});
