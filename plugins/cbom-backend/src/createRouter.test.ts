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

import { mockServices } from '@backstage/backend-test-utils';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import express from 'express';
import request from 'supertest';
import { type CbomService } from './CbomService';
import { createRouter } from './createRouter';
import { component } from './testEntities';

describe('createRouter', () => {
  it('counts a component that has not been collected yet as unreadable', async () => {
    const app = express().use(
      createRouter({
        httpAuth: mockServices.httpAuth(),
        catalog: catalogServiceMock({ entities: [component('new')] }),
        service: {
          summaries: async () => [],
          flagged: async () => [],
          expiring: async () => [],
        } as unknown as CbomService,
        statuses: [],
        decisions: [],
        expiryWindowDays: 60,
      }),
    );
    const res = await request(app).get('/portfolio');
    expect(res.body.owners).toEqual([
      {
        owner: 'group:default/payments',
        components: 1,
        unreadable: 1,
        total: 0,
        counts: {},
        flagged: 0,
        decided: 0,
      },
    ]);
  });
});
