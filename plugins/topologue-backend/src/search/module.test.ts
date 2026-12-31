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

import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { searchIndexRegistryExtensionPoint } from '@backstage/plugin-search-backend-node/alpha';
import defaultExport, { searchModuleTopologue } from '../search';

describe('searchModuleTopologue', () => {
  const boot = async (data: object) => {
    const addCollator = jest.fn();
    const createScheduledTaskRunner = jest.fn(() => ({ run: jest.fn() }));
    await startTestBackend({
      extensionPoints: [[searchIndexRegistryExtensionPoint, { addCollator }]],
      features: [
        searchModuleTopologue,
        mockServices.rootConfig.factory({ data }),
        mockServices.scheduler.mock({ createScheduledTaskRunner }).factory,
      ],
    });
    return { addCollator, createScheduledTaskRunner };
  };

  it('T-TOPO-SRCH-1 adds the architecture collator on a default schedule, and is the default export', async () => {
    const { addCollator, createScheduledTaskRunner } = await boot({});
    expect(addCollator).toHaveBeenCalledTimes(1);
    expect(addCollator.mock.calls[0][0].factory.type).toBe('architecture');
    expect(createScheduledTaskRunner).toHaveBeenCalledWith({
      frequency: { minutes: 30 },
      timeout: { minutes: 15 },
      initialDelay: { seconds: 30 },
    });
    expect(defaultExport).toBe(searchModuleTopologue);
  });

  it('T-TOPO-SRCH-1 uses the configured schedule', async () => {
    const { createScheduledTaskRunner } = await boot({
      topologue: {
        search: {
          schedule: { frequency: { hours: 2 }, timeout: { minutes: 5 } },
        },
      },
    });
    expect(createScheduledTaskRunner).toHaveBeenCalledWith(
      expect.objectContaining({ frequency: { hours: 2 } }),
    );
  });
});
