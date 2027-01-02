import { coreExtensionData } from '@backstage/frontend-plugin-api';
import {
  createExtensionTester,
  mockApis,
  renderTestApp,
} from '@backstage/frontend-test-utils';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import {
  SearchFilterBlueprint,
  SearchFilterResultTypeBlueprint,
  SearchResultListItemBlueprint,
} from '@backstage/plugin-search-react/alpha';
import { screen } from '@testing-library/react';
import { decisionRecordsPlugin } from './plugin';
import { makeApi, renderWith } from './testUtils';

describe('decisionRecordsPlugin', () => {
  it('serves the decisions page at /decisions and builds its client from the discovery and fetch APIs', async () => {
    const fetch = jest.fn(async () => ({
      ok: true,
      json: async () => ({ items: [] }),
    }));
    renderTestApp({
      features: [decisionRecordsPlugin],
      initialRouteEntries: ['/decisions'],
      apis: [
        [
          catalogApiRef,
          {
            queryEntities: async () => ({
              items: [],
              totalItems: 0,
              pageInfo: {},
            }),
            getEntityFacets: async () => ({ facets: {} }),
          },
        ],
        mockApis.discovery({ baseUrl: 'http://backend' }),
        [(await import('@backstage/core-plugin-api')).fetchApiRef, { fetch }],
      ] as never,
    });
    expect(
      await screen.findByRole(
        'complementary',
        { name: 'Filters' },
        { timeout: 20000 },
      ),
    ).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith(
      'http://backend/api/decision-records/org-units',
    );
  });

  it('T-FE-REL-3 adds a Decisions tab to what can be decided about', () => {
    const tab = createExtensionTester(
      decisionRecordsPlugin.getExtension(
        'entity-content:decision-records/decisions' as never,
      ),
    );
    expect(tab).toBeTruthy();
  });

  it('T-FE-NAV-3 offers Explore, Dashboard, Attention, Health, Adoption, Engagement, Quality and Publish as sub-pages, in that order', () => {
    const ids = [
      'explore',
      'dashboard',
      'attention',
      'health',
      'adoption',
      'engagement',
      'quality',
      'publish',
    ];
    const titles = [
      'Explore',
      'Dashboard',
      'Attention',
      'Health',
      'Adoption',
      'Engagement',
      'Quality',
      'Publish',
    ];
    ids.forEach((id, i) => {
      const sub = createExtensionTester(
        decisionRecordsPlugin.getExtension(
          `sub-page:decision-records/${id}` as never,
        ) as never,
      );
      expect(sub.get(coreExtensionData.title)).toBe(titles[i]);
      expect(sub.get(coreExtensionData.routePath)).toBe(id);
    });
    expect(
      decisionRecordsPlugin.getExtension('page:decision-records'),
    ).toBeDefined();
  });

  it('T-FE-NAV-1 adds Decisions to the sidebar: the page carries a title, an icon and a route ref', () => {
    const page = createExtensionTester(
      decisionRecordsPlugin.getExtension('page:decision-records'),
    );
    expect(page.get(coreExtensionData.title)).toBe('Decisions');
    expect(page.get(coreExtensionData.icon)).toBeTruthy();
    expect(page.get(coreExtensionData.routeRef)).toBe(
      decisionRecordsPlugin.routes.root,
    );
  });

  it('T-SRCH-COV-4 offers ADR and RFC as result types', () => {
    const type = (id: string) =>
      createExtensionTester(
        decisionRecordsPlugin.getExtension(
          `search-filter-result-type:decision-records/${id}` as never,
        ) as never,
      ).get(SearchFilterResultTypeBlueprint.dataRefs.resultType as never) as {
        value: string;
        name: string;
      };
    expect(type('adr')).toMatchObject({ value: 'adr', name: 'ADRs' });
    expect(type('rfc')).toMatchObject({ value: 'rfc', name: 'RFCs' });
  });

  it('T-SRCH-COV-5 shows a decision hit through its own result item, and leaves other hits to other items', async () => {
    const item = createExtensionTester(
      decisionRecordsPlugin.getExtension(
        'search-result-list-item:decision-records' as never,
      ) as never,
    ).get(SearchResultListItemBlueprint.dataRefs.item as never) as {
      predicate: (r: { type: string }) => boolean;
      component: (p: { result: object }) => JSX.Element | null;
    };
    expect(item.predicate({ type: 'adr' })).toBe(true);
    expect(item.predicate({ type: 'rfc' })).toBe(true);
    expect(item.predicate({ type: 'software-catalog' })).toBe(false);
    const Item = item.component;
    await renderWith(
      <Item
        result={{ title: 'Use Kafka', text: '', location: '/x', kind: 'ADR' }}
      />,
      makeApi({}),
    );
    expect(
      await screen.findByRole('link', { name: 'Use Kafka' }),
    ).toBeInTheDocument();
  });

  it('T-SRCH-FE-2 adds the decision facets to the search page filters', () => {
    const filter = createExtensionTester(
      decisionRecordsPlugin.getExtension(
        'search-filter:decision-records' as never,
      ) as never,
    ).get(SearchFilterBlueprint.dataRefs.searchFilters as never) as {
      component: unknown;
    };
    expect(filter.component).toBeInstanceOf(Function);
  });
});
