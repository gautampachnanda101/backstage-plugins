import { permissionApiRef } from '@backstage/plugin-permission-react';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { TestApiProvider } from '@backstage/test-utils';
import { fireEvent, render } from '@testing-library/react';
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
    savedSearches: {
      list: async () => [],
      save: never,
      remove: async () => {},
    },
    recordHealth: never,
    publishTargets: async () => ({ publishers: [] }),
    publishStates: async () => [],
    publish: never,
    publishMany: never,
    orgUnits: async () => [],
    findings: async () => {
      const c = new FindingCatalogue();
      return { items: c.all(), fallback: c.fallback() };
    },
    scoring: async () => ({ total: 100, items: [] }),
    about: async () => ({
      dataSource: 'scm' as const,
      showLogins: false,
      pageNotes: {
        compliance:
          'Records that are less than 80% complete do not follow their template.',
        sla: 'Open decision pull requests against the review limits.',
        links: 'How each record links to others.',
        impact:
          'How useful each decision has been. The score is an indicator to read together with the record, not a verdict.',
        beforeAfter:
          'This shows what changed around the decision. It does not show that the decision caused the change.',
      },
    }),
    repository: never,
    scmUsage: async () => ({ hosts: [] }),
    engagement: never,
    contributors: never,
    sla: never,
    compliance: never,
    links: never,
    impact: never,
    attention: async () => ({
      items: [],
      total: 0,
      considered: 0,
      unranked: 0,
      rank: 'checks' as const,
    }),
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
  // the page asks whether the reader may publish; unless a test says otherwise the answer is no
  const denyAll = [
    permissionApiRef,
    { authorize: async () => ({ result: AuthorizeResult.DENY }) },
  ] as const;
  const asksPermission = extra.some(([ref]) => ref === permissionApiRef);
  const result = render(
    <TestApiProvider
      apis={[
        [decisionRecordsApiRef, api],
        ...(asksPermission ? [] : [denyAll]),
        ...extra,
      ]}
    >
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

/** Presses every sort button and types into every search box in the page, so that each column's sort and search value is used (FE-TBL-1). */
export function exerciseTables() {
  for (const b of document.querySelectorAll<HTMLButtonElement>(
    'th[aria-sort] button',
  )) {
    fireEvent.click(b);
    fireEvent.click(b);
  }
  for (const box of document.querySelectorAll<HTMLInputElement>(
    'input[type="search"]',
  )) {
    fireEvent.change(box, { target: { value: 'a' } });
    fireEvent.change(box, { target: { value: '' } });
  }
}
