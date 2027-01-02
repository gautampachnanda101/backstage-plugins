import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { fireEvent, screen, within } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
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
    ['attention', 'Fix these first'],
    ['adoption', 'Coverage'],
    ['health', 'Records that need attention'],
    ['engagement', 'Engagement by record'],
    ['quality', 'Template compliance'],
    ['publish', 'Publish records'],
  ])('shows the %s section from the URL', async (tab, heading) => {
    await page(`/?tab=${tab}`);
    expect(
      await screen.findByRole('heading', { name: heading }),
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

  it('T-FE-COV-4 takes the section from the path under /decisions, which the cards and widgets link to', async () => {
    await renderWith(
      <Routes>
        <Route path="/decisions/*" element={<DecisionsPage />} />
      </Routes>,
      api,
      [[catalogApiRef, catalog]],
      '/decisions/dashboard',
    );
    expect(
      await screen.findByRole('heading', { name: 'Key figures' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Health' })).toHaveAttribute(
      'href',
      '/decisions/health',
    );
    fireEvent.click(screen.getByRole('link', { name: 'Health' }));
    expect(
      await screen.findByRole('heading', {
        name: 'Records that need attention',
      }),
    ).toBeInTheDocument();
  });

  it('T-FE-TBL-6 reads the table settings and applies them to the tables of the page', async () => {
    const about = jest.fn(async () => ({
      dataSource: 'demo' as const,
      showLogins: false,
      tables: {
        impact: {
          defaultSort: { column: 'score', descending: true },
          hide: ['band'],
        },
      },
    }));
    const row = (ref: string, title: string, score: number) => ({
      ref,
      kind: 'ADR',
      title,
      score,
      factors: [],
      percentile: 50,
      band: 'typical' as const,
    });
    await renderWith(
      <DecisionsPage />,
      {
        ...api,
        about,
        impact: async () => ({
          total: 2,
          items: [
            row('adr:default/a', 'Low one', 10),
            row('adr:default/b', 'High one', 90),
          ],
        }),
      } as never,
      [[catalogApiRef, catalog]],
      '/?tab=quality',
    );
    const table = await screen.findByRole('table', {
      name: 'Records ranked by impact',
    });
    expect(
      within(table).queryByRole('columnheader', {
        name: /Compared with others/,
      }),
    ).toBeNull();
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows[0]).toHaveTextContent('High one');
    expect(about).toHaveBeenCalled();
  });
});
