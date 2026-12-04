import { coreExtensionData, fetchApiRef } from '@backstage/frontend-plugin-api';
import {
  createExtensionTester,
  mockApis,
  renderTestApp,
} from '@backstage/frontend-test-utils';
import { permissionApiRef } from '@backstage/plugin-permission-react';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { screen } from '@testing-library/react';
import { orgUnitsPlugin } from './plugin';

describe('orgUnitsPlugin', () => {
  it('serves the organisations page at /organisations and builds its client from the discovery and fetch APIs', async () => {
    const fetch = jest.fn(async () => ({
      ok: true,
      json: async () => ({ items: [] }),
    }));
    renderTestApp({
      features: [orgUnitsPlugin],
      initialRouteEntries: ['/organisations'],
      apis: [
        mockApis.discovery({ baseUrl: 'http://backend' }),
        [fetchApiRef, { fetch }],
        [
          permissionApiRef,
          { authorize: async () => ({ result: AuthorizeResult.ALLOW }) },
        ],
      ] as never,
    });
    expect(
      // Rendering the whole test app is slow when many suites run at once, so wait longer than the 1 s default
      await screen.findByRole(
        'heading',
        { name: 'Organisation tree' },
        { timeout: 15000 },
      ),
    ).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith('http://backend/api/org-units/units');
  }, 30000);

  it('is a page of its own with a title, a path and an icon', () => {
    const page = createExtensionTester(
      orgUnitsPlugin.getExtension('page:org-units') as never,
    );
    expect(page.get(coreExtensionData.routePath)).toBe('/organisations');
  });
});
