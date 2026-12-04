import {
  coreServices,
  createBackendPlugin,
  resolvePackagePath,
} from '@backstage/backend-plugin-api';
import { eventsServiceRef } from '@backstage/plugin-events-node';
import {
  OrgUnit,
  orgUnitsPermissions,
} from '@backstage-community/plugin-org-units-common';
import { createRouter } from './createRouter';
import { OrgUnitService } from './OrgUnitService';

/** The org-units backend plugin: the organisation tree, its REST API and its database. @public */
export const orgUnitsPlugin = createBackendPlugin({
  pluginId: 'org-units',
  register(env) {
    env.registerInit({
      deps: {
        config: coreServices.rootConfig,
        database: coreServices.database,
        httpRouter: coreServices.httpRouter,
        httpAuth: coreServices.httpAuth,
        userInfo: coreServices.userInfo,
        auth: coreServices.auth,
        permissions: coreServices.permissions,
        permissionsRegistry: coreServices.permissionsRegistry,
        auditor: coreServices.auditor,
        events: eventsServiceRef,
      },
      async init({
        config,
        database,
        httpRouter,
        httpAuth,
        userInfo,
        auth,
        permissions,
        permissionsRegistry,
        auditor,
        events,
      }) {
        const knex = await database.getClient();
        await knex.migrate.latest({
          directory: resolvePackagePath(
            '@backstage-community/plugin-org-units-backend',
            'migrations',
          ),
        });
        permissionsRegistry.addPermissions(orgUnitsPermissions);

        const configUnits = (
          config.getOptionalConfigArray('orgUnits.units') ?? []
        ).map(
          (c): OrgUnit => ({
            id: c.getString('id'),
            name: c.getString('name'),
            type: c.getString('type') as OrgUnit['type'],
            ...(c.has('parent') ? { parentId: c.getString('parent') } : {}),
          }),
        );

        const service = new OrgUnitService(
          knex,
          events,
          {
            async createEvent(o) {
              const e = await auditor.createEvent({
                eventId: o.eventId,
                severityLevel: 'medium',
                meta: o.meta as never,
              });
              return { success: () => e.success(), fail: x => e.fail(x) };
            },
          },
          () => configUnits.map(u => u.id),
        );

        httpRouter.addAuthPolicy({ path: '/health', allow: 'unauthenticated' });
        httpRouter.use(
          createRouter({
            httpAuth,
            permissions,
            userRef: async c =>
              auth.isPrincipal(c, 'user')
                ? (await userInfo.getUserInfo(c)).userEntityRef
                : 'service:default/org-units',
            service,
            configUnits: () => configUnits,
          }),
        );
      },
    });
  },
});
