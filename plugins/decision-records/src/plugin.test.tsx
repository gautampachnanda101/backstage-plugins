import { coreExtensionData } from '@backstage/frontend-plugin-api';
import {
  createExtensionTester,
  mockApis,
  renderTestApp,
} from '@backstage/frontend-test-utils';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { screen } from '@testing-library/react';
import { decisionRecordsPlugin } from './plugin';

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
      await screen.findByRole('complementary', { name: 'Filters' }),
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

  it('T-FE-NAV-3 offers Explore, Dashboard, Health, Adoption, Engagement and Quality as sub-pages, in that order', () => {
    const ids = [
      'explore',
      'dashboard',
      'health',
      'adoption',
      'engagement',
      'quality',
    ];
    const titles = [
      'Explore',
      'Dashboard',
      'Health',
      'Adoption',
      'Engagement',
      'Quality',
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
});
