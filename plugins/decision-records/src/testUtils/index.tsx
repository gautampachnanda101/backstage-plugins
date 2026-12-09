import { TestApiProvider } from '@backstage/test-utils';
import { render } from '@testing-library/react';
import { axe } from 'jest-axe';
import { ReactElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { FindingCatalogue } from '@gpachnanda/plugin-decision-records-common';
import {
  DecisionRecordsApi,
  decisionRecordsApiRef,
} from '../api/DecisionRecordsClient';

export function makeApi(
  over: Partial<DecisionRecordsApi> = {},
): DecisionRecordsApi {
  const never = () => Promise.reject(new Error('not stubbed'));
  return {
    dashboard: never,
    adoption: never,
    healthPage: never,
    recordBody: never,
    recordHealth: never,
    orgUnits: async () => [],
    findings: async () => {
      const c = new FindingCatalogue();
      return { items: c.all(), fallback: c.fallback() };
    },
    scoring: async () => ({ total: 100, items: [] }),
    about: async () => ({ dataSource: 'scm' as const, showLogins: false }),
    scmUsage: async () => ({ hosts: [] }),
    engagement: never,
    contributors: never,
    sla: never,
    compliance: never,
    links: never,
    impact: never,
    repositories: never,
    recordEngagement: never,
    recordLinks: never,
    ...over,
  };
}

export async function renderWith(
  ui: ReactElement,
  api: DecisionRecordsApi,
  extra: Array<readonly [any, any]> = [],
  route = '/',
) {
  const result = render(
    <TestApiProvider apis={[[decisionRecordsApiRef, api], ...extra]}>
      <MemoryRouter initialEntries={[route]}>{ui}</MemoryRouter>
    </TestApiProvider>,
  );
  return result;
}

/** Every component test runs the accessibility checker (ADR017). */
export async function expectNoA11yViolations(container: HTMLElement) {
  const results = await axe(container);
  expect(results).toHaveNoViolations();
}
