import {
  ApiBlueprint,
  PageBlueprint,
  SubPageBlueprint,
  createFrontendPlugin,
  createRouteRef,
  discoveryApiRef,
  fetchApiRef,
} from '@backstage/frontend-plugin-api';
import { HomePageWidgetBlueprint } from '@backstage/plugin-home-react/alpha';
import {
  EntityCardBlueprint,
  EntityContentBlueprint,
} from '@backstage/plugin-catalog-react/alpha';
import {
  DecisionRecordsClient,
  decisionRecordsApiRef,
} from './api/DecisionRecordsClient';
import {
  isDecidable,
  isDecisionRecord,
  loadAdoption,
  loadDashboard,
  loadDecisionCard,
  loadDecisionHealthWidget,
  loadOpenProposalsWidget,
  loadDecisionsCard,
  loadEngagement,
  loadExplore,
  loadHealth,
  loadQuality,
  loadRepositories,
  loadRecordContent,
} from './loaders';
import { DecisionsIcon } from './components/DecisionsIcon';

const rootRouteRef = createRouteRef();

const decisionRecordsApi = ApiBlueprint.make({
  params: defineParams =>
    defineParams({
      api: decisionRecordsApiRef,
      deps: { discoveryApi: discoveryApiRef, fetchApi: fetchApiRef },
      factory: ({ discoveryApi, fetchApi }) =>
        new DecisionRecordsClient({ discoveryApi, fetchApi }),
    }),
});

const decisionsPage = PageBlueprint.make({
  params: {
    path: '/decisions',
    title: 'Decisions',
    icon: <DecisionsIcon />,
    routeRef: rootRouteRef,
  },
});

const subPages = [
  ['explore', 'Explore', loadExplore],
  ['dashboard', 'Dashboard', loadDashboard],
  ['health', 'Health', loadHealth],
  ['adoption', 'Adoption', loadAdoption],
  ['engagement', 'Engagement', loadEngagement],
  ['quality', 'Quality', loadQuality],
  ['repositories', 'Repository insights', loadRepositories],
].map(([path, title, loader]) =>
  SubPageBlueprint.make({
    attachTo: { id: 'page:decision-records', input: 'pages' },
    name: path as string,
    params: {
      path: path as string,
      title: title as string,
      loader: loader as () => Promise<JSX.Element>,
    },
  }),
);

const recordContent = EntityContentBlueprint.make({
  params: {
    path: '/decision',
    title: 'Decision',
    filter: isDecisionRecord,
    loader: loadRecordContent,
  },
});

const decisionCard = EntityCardBlueprint.make({
  name: 'decision',
  params: {
    type: 'content',
    filter: isDecisionRecord,
    loader: loadDecisionCard,
  },
});

const decisionsCard = EntityCardBlueprint.make({
  params: {
    filter: isDecidable,
    loader: loadDecisionsCard,
  },
});

const openProposalsWidget = HomePageWidgetBlueprint.make({
  name: 'open-proposals',
  params: {
    name: 'OpenProposals',
    title: 'Decisions waiting',
    description: 'ADRs and RFCs that are proposed or in review',
    components: loadOpenProposalsWidget,
    layout: { height: { defaultRows: 4 } },
  },
});

const decisionHealthWidget = HomePageWidgetBlueprint.make({
  name: 'decision-health',
  params: {
    name: 'DecisionHealth',
    title: 'Decision health',
    description: 'Records, average health, open proposals and coverage',
    components: loadDecisionHealthWidget,
    layout: { height: { defaultRows: 4 } },
  },
});

/** The decision-records frontend plugin (new frontend system). @public */
export const decisionRecordsPlugin = createFrontendPlugin({
  pluginId: 'decision-records',
  routes: { root: rootRouteRef },
  extensions: [
    decisionRecordsApi,
    decisionsPage,
    ...subPages,
    recordContent,
    decisionCard,
    decisionsCard,
    openProposalsWidget,
    decisionHealthWidget,
  ],
});
