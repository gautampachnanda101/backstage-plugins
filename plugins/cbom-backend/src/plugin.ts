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

import {
  coreServices,
  createBackendPlugin,
  resolvePackagePath,
} from '@backstage/backend-plugin-api';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import { CbomService } from './CbomService';
import { cbomSettingsFromConfig } from './config';
import { createRouter } from './createRouter';
import { listComponents } from './listComponents';

/** The cbom backend plugin: collects each component's CBOM and serves it (SPEC-12). @public */
export const cbomPlugin = createBackendPlugin({
  pluginId: 'cbom',
  register(env) {
    env.registerInit({
      deps: {
        config: coreServices.rootConfig,
        logger: coreServices.logger,
        database: coreServices.database,
        httpRouter: coreServices.httpRouter,
        httpAuth: coreServices.httpAuth,
        auth: coreServices.auth,
        urlReader: coreServices.urlReader,
        scheduler: coreServices.scheduler,
        catalog: catalogServiceRef,
      },
      async init(deps) {
        const settings = cbomSettingsFromConfig(deps.config);
        const knex = await deps.database.getClient();
        await knex.migrate.latest({
          directory: resolvePackagePath(
            '@gpachnanda/plugin-cbom-backend',
            'migrations',
          ),
        });
        const service = new CbomService({
          knex,
          logger: deps.logger,
          urlReader: deps.urlReader,
          settings,
        });
        await deps.scheduler.scheduleTask({
          id: 'cbom-collect',
          ...settings.schedule,
          fn: async () => {
            await service.collect(
              await listComponents(
                deps.catalog,
                await deps.auth.getOwnServiceCredentials(),
              ),
            );
          },
        });
        deps.httpRouter.use(
          createRouter({
            httpAuth: deps.httpAuth,
            catalog: deps.catalog,
            service,
            statuses: settings.statuses,
            decisions: settings.decisions,
            expiryWindowDays: settings.expiryWindowDays,
          }),
        );
      },
    });
  },
});
