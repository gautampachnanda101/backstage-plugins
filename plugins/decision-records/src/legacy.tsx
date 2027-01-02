/*
 * The same screens for apps on the legacy frontend system (FE-EXT-4). Apps on the new system use `./plugin`.
 */
import {
  createApiFactory,
  createComponentExtension,
  createPlugin,
  createRoutableExtension,
  createRouteRef,
  discoveryApiRef,
  fetchApiRef,
} from '@backstage/core-plugin-api';
import {
  DecisionRecordsClient,
  decisionRecordsApiRef,
} from './api/DecisionRecordsClient';

const rootLegacyRouteRef = createRouteRef({ id: 'decision-records' });

/** The plugin for apps on the legacy frontend system. It registers the API client. @public */
export const decisionRecordsLegacyPlugin = createPlugin({
  id: 'decision-records',
  routes: { root: rootLegacyRouteRef },
  apis: [
    createApiFactory({
      api: decisionRecordsApiRef,
      deps: { discoveryApi: discoveryApiRef, fetchApi: fetchApiRef },
      factory: ({ discoveryApi, fetchApi }) =>
        new DecisionRecordsClient({ discoveryApi, fetchApi }),
    }),
  ],
});

/** The Decisions page. Mount it at `/decisions`, where the cards and widgets link to. @public */
export const DecisionsPage: () => JSX.Element =
  decisionRecordsLegacyPlugin.provide(
    createRoutableExtension({
      name: 'DecisionsPage',
      component: () =>
        import('./components/DecisionsPage').then(m => m.DecisionsPage),
      mountPoint: rootLegacyRouteRef,
    }),
  );

function lazyComponent<T extends (props: any) => JSX.Element | null>(
  name: string,
  load: () => Promise<T>,
) {
  return decisionRecordsLegacyPlugin.provide(
    createComponentExtension({ name, component: { lazy: load } }),
  );
}

/** The Decision tab of an ADR or RFC page. @public */
export const EntityDecisionContent: () => JSX.Element | null = lazyComponent(
  'EntityDecisionContent',
  () => import('./components/RecordContent').then(m => m.RecordContent),
);

/** The record's own card, for the Overview of an ADR or RFC. @public */
export const EntityDecisionCard: () => JSX.Element | null = lazyComponent(
  'EntityDecisionCard',
  () => import('./components/DecisionCard').then(m => m.DecisionCard),
);

/** The decisions about a component, system, API, resource, domain or group. @public */
export const EntityDecisionsCard: () => JSX.Element | null = lazyComponent(
  'EntityDecisionsCard',
  () => import('./components/DecisionsCard').then(m => m.DecisionsCard),
);

/** Home page widget: decisions waiting. @public */
export const OpenProposalsHomeWidget: () => JSX.Element | null = lazyComponent(
  'OpenProposalsHomeWidget',
  () =>
    import('./components/OpenProposalsWidget').then(m => m.OpenProposalsWidget),
);

/** Home page widget: decision health. @public */
export const DecisionHealthHomeWidget: () => JSX.Element | null = lazyComponent(
  'DecisionHealthHomeWidget',
  () =>
    import('./components/DecisionHealthWidget').then(
      m => m.DecisionHealthWidget,
    ),
);

/** An ADR or RFC in search results. @public */
export const DecisionSearchResultListItem: (props: {
  result?: object;
  rank?: number;
}) => JSX.Element | null = lazyComponent('DecisionSearchResultListItem', () =>
  import('./components/DecisionSearchResult').then(m => m.DecisionSearchResult),
);

/** The filters of decision search. @public */
export const DecisionSearchFacets: (props: {
  className?: string;
}) => JSX.Element | null = lazyComponent('DecisionSearchFacets', () =>
  import('./components/DecisionFacets').then(m => m.DecisionFacets),
);
