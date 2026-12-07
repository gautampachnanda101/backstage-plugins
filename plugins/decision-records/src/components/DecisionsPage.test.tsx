import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { fireEvent, screen } from '@testing-library/react';
import { DecisionsPage } from './DecisionsPage';
import { expectNoA11yViolations, makeApi, renderWith } from '../testUtils';

const kpis = {
  records: 1,
  averageHealth: 90,
  openProposals: 0,
  staleProposals: 0,
  mergedWithoutReview: 0,
  medianDaysToDecision: null,
  componentsOwned: 0,
  componentsWithAdr: 0,
  coverage: null,
  rfcToAdr: null,
};
const api = makeApi({
  dashboard: async () => ({
    unit: 'x',
    kpis,
    statusByCategory: {},
    monthly: [],
    git: { openPrs: 0, reviewComments: 0 },
    issues: {},
    children: [],
  }),
  adoption: async () => ({
    unit: 'x',
    kpis,
    rows: [],
    templateMix: {},
    lifecycleMix: {},
    matrix: [],
  }),
  repositories: async () => ({ total: 0, items: [] }),
  healthPage: async () => ({ unit: 'x', total: 0, items: [] }),
  engagement: async () => ({ total: 0, items: [] }),
  contributors: async () => ({ total: 0, items: [] }),
  compliance: async () => ({
    total: 0,
    items: [],
    summary: { total: 0, compliant: 0, compliance: null, byTemplate: [] },
  }),
  sla: async () => ({
    total: 0,
    items: [],
    summary: { counts: { ok: 0, 'at-risk': 0, breached: 0 }, compliance: null },
  }),
  links: async () => ({ total: 0, items: [] }),
  impact: async () => ({ total: 0, items: [] }),
});
const catalog = {
  queryEntities: async () => ({ items: [], totalItems: 0, pageInfo: {} }),
  getEntityFacets: async () => ({ facets: {} }),
};
const page = (route = '/') =>
  renderWith(<DecisionsPage />, api, [[catalogApiRef, catalog]], route);

describe('DecisionsPage', () => {
  it('opens on Explore and names the sections in a labelled navigation, with no violations', async () => {
    const { container } = await page();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Decision records' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('navigation', { name: 'Decision records sections' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Explore' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(
      await screen.findByRole('heading', {
        name: 'Decision records',
        level: 2,
      }),
    ).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it.each([
    ['dashboard', 'Key figures'],
    ['adoption', 'Coverage'],
    ['health', 'Records that need attention'],
    ['engagement', 'Engagement by record'],
    ['quality', 'Template compliance'],
  ])('shows the %s section from the URL', async (tab, heading) => {
    await page(`/?tab=${tab}`);
    expect(
      await screen.findByRole('heading', { name: heading }),
    ).toBeInTheDocument();
  });

  it('shows the repositories section from the URL', async () => {
    await page('/?tab=repositories');
    expect(
      await screen.findByText(/No repository facts yet/),
    ).toBeInTheDocument();
  });

  it('switches sections with the links and falls back to Explore for an unknown one', async () => {
    await page('/?tab=bogus');
    expect(screen.getByRole('link', { name: 'Explore' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    fireEvent.click(screen.getByRole('link', { name: 'Dashboard' }));
    expect(
      await screen.findByRole('heading', { name: 'Key figures' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('link', { name: 'Explore' })).not.toHaveAttribute(
      'aria-current',
    );
  });
});
