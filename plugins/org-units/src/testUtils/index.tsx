import { TestApiProvider } from '@backstage/test-utils';
import { permissionApiRef } from '@backstage/plugin-permission-react';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { ApiRef, configApiRef } from '@backstage/core-plugin-api';
import { render } from '@testing-library/react';
import { axe } from 'jest-axe';
import { ReactElement } from 'react';
import { OrgUnitsApi, orgUnitsApiRef } from '../api/OrgUnitsClient';

export function makeApi(over: Partial<OrgUnitsApi> = {}): OrgUnitsApi {
  const never = () => Promise.reject(new Error('not stubbed'));
  return {
    list: async () => [],
    create: never,
    remove: never,
    hasArchitecture: async () => false,
    architecture: async () => [],
    ...over,
  };
}

export async function renderWith(
  ui: ReactElement,
  api: OrgUnitsApi,
  allowed = true,
  /** the address of the app, when a test needs links below a path */
  baseUrl?: string,
) {
  const permissions = {
    authorize: async () => ({
      result: allowed ? AuthorizeResult.ALLOW : AuthorizeResult.DENY,
    }),
  };
  const apis: Array<[ApiRef<unknown>, unknown]> = [
    [orgUnitsApiRef, api],
    [permissionApiRef, permissions],
  ];
  if (baseUrl !== undefined)
    apis.push([configApiRef, { getOptionalString: () => baseUrl }]);
  return render(<TestApiProvider apis={apis as never}>{ui}</TestApiProvider>);
}

/** Every component test runs the accessibility checker (ADR017). */
export async function expectNoA11yViolations(container: HTMLElement) {
  const results = await axe(container);
  expect(results).toHaveNoViolations();
}
