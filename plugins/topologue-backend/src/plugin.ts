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
import { CatalogDiagramService } from './CatalogDiagramService';
import { ExportService } from './ExportService';
import { topologueSettingsFromConfig } from './config';
import { createRouter } from './createRouter';
import { listEntities } from './listEntities';
import { loadLibrary } from './loadLibrary';

/** The topologue backend plugin: finds each entity's Topologue export and serves its pictures (SPEC-13). @public */
export const topologuePlugin = createBackendPlugin({
  pluginId: 'topologue',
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
        const settings = topologueSettingsFromConfig(deps.config);
        const knex = await deps.database.getClient();
        await knex.migrate.latest({
          directory: resolvePackagePath(
            '@gpachnanda/plugin-topologue-backend',
            'migrations',
          ),
        });
        const service = new ExportService({
          knex,
          logger: deps.logger,
          urlReader: deps.urlReader,
          settings,
          now: () => new Date(),
        });
        await deps.scheduler.scheduleTask({
          id: 'topologue-collect',
          ...settings.schedule,
          fn: async () => {
            await service.collect(
              await listEntities(
                deps.catalog,
                await deps.auth.getOwnServiceCredentials(),
              ),
            );
          },
        });
        deps.httpRouter.use(
          createRouter({
            httpAuth: deps.httpAuth,
            logger: deps.logger,
            catalog: deps.catalog,
            service,
            diagrams: new CatalogDiagramService({
              catalog: deps.catalog,
              loadLibrary: () => loadLibrary(settings.library),
              maxEntities: settings.maxEntities,
            }),
          }),
        );
      },
    });
  },
});
