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
  loadAttention,
  loadDashboard,
  loadDecisionCard,
  loadDecisionHealthWidget,
  loadOpenProposalsWidget,
  loadDecisionsCard,
  loadEngagement,
  loadExplore,
  loadHealth,
  loadQuality,
  loadPublish,
  loadRecordContent,
  loadSearchResult,
} from './loaders';
import {
  SearchFilterBlueprint,
  SearchFilterResultTypeBlueprint,
  SearchResultListItemBlueprint,
} from '@backstage/plugin-search-react/alpha';
import { DecisionFacets } from './components/DecisionFacets';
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
  ['attention', 'Attention', loadAttention],
  ['health', 'Health', loadHealth],
  ['adoption', 'Adoption', loadAdoption],
  ['engagement', 'Engagement', loadEngagement],
  ['quality', 'Quality', loadQuality],
  ['publish', 'Publish', loadPublish],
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

// A tab with every decision about the entity, from any repository. The stock ADR tab reads only the folder named by
// `backstage.io/adr-location` in the entity's own repository, so it misses records kept elsewhere (FE-REL-3).
const decisionsContent = EntityContentBlueprint.make({
  name: 'decisions',
  params: {
    path: '/decisions',
    title: 'Decisions',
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

// ADRs and RFCs in search results (SRCH-FE-1, SRCH-FE-2, SRCH-FE-5). The collator names the two types `adr` and `rfc`.
const searchResult = SearchResultListItemBlueprint.make({
  params: {
    predicate: result => result.type === 'adr' || result.type === 'rfc',
    icon: <DecisionsIcon />,
    component: async () => loadSearchResult(),
  },
});

const searchTypes = [
  ['adr', 'ADRs'],
  ['rfc', 'RFCs'],
].map(([value, name]) =>
  SearchFilterResultTypeBlueprint.make({
    name: value,
    params: { value, name, icon: <DecisionsIcon /> },
  }),
);

// The facets of decision search (SRCH-FE-3, SRCH-FE-4).
const searchFacets = SearchFilterBlueprint.make({
  params: {
    component: ({ className }) => <DecisionFacets className={className} />,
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
    decisionsContent,
    openProposalsWidget,
    decisionHealthWidget,
    searchResult,
    ...searchTypes,
    searchFacets,
  ],
});
