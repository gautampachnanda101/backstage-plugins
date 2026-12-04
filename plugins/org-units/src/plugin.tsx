import {
  ApiBlueprint,
  PageBlueprint,
  createFrontendPlugin,
  createRouteRef,
  discoveryApiRef,
  fetchApiRef,
} from '@backstage/frontend-plugin-api';
import { OrgUnitsClient, orgUnitsApiRef } from './api/OrgUnitsClient';
import { OrgUnitsIcon } from './components/OrgUnitsIcon';
import { loadOrgUnitsPage } from './loaders';

const rootRouteRef = createRouteRef();

const orgUnitsApi = ApiBlueprint.make({
  params: defineParams =>
    defineParams({
      api: orgUnitsApiRef,
      deps: { discoveryApi: discoveryApiRef, fetchApi: fetchApiRef },
      factory: ({ discoveryApi, fetchApi }) =>
        new OrgUnitsClient({ discoveryApi, fetchApi }),
    }),
});

// Its own sidebar entry, like Notifications: the tree belongs to the whole company, not to one plugin.
const orgUnitsPage = PageBlueprint.make({
  params: {
    path: '/organisations',
    title: 'Organisations',
    icon: <OrgUnitsIcon />,
    routeRef: rootRouteRef,
    loader: loadOrgUnitsPage,
  },
});

/** The org-units frontend plugin (new frontend system). @public */
export const orgUnitsPlugin = createFrontendPlugin({
  pluginId: 'org-units',
  routes: { root: rootRouteRef },
  extensions: [orgUnitsApi, orgUnitsPage],
});
