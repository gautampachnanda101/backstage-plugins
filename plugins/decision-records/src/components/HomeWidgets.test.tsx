import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { screen } from '@testing-library/react';
import { DecisionHealthWidget } from './DecisionHealthWidget';
import { OpenProposalsWidget } from './OpenProposalsWidget';
import { expectNoA11yViolations, makeApi, renderWith } from '../testUtils';

const kpis = {
  records: 15,
  averageHealth: 95,
  openProposals: 3,
  staleProposals: 1,
  coverage: 67,
};
const rec = (name: string, status: string, category: string, title = true) => ({
  kind: 'RFC',
  metadata: { name, ...(title ? { title: `Title ${name}` } : {}) },
  spec: { status, statusCategory: category },
});

describe('OpenProposalsWidget', () => {
  it('T-FE-HOME-1 lists the proposals waiting for a decision, with no accessibility violations', async () => {
    const queryEntities = jest.fn().mockResolvedValue({
      items: [
        rec('a', 'proposed', 'open'),
        rec('b', 'in-review', 'open', false),
      ],
      pageInfo: {},
    });
    const { container } = await renderWith(<OpenProposalsWidget />, makeApi(), [
      [catalogApiRef, { queryEntities }],
    ]);
    expect(
      await screen.findByRole('link', { name: 'Title a' }),
    ).toHaveAttribute('href', '/catalog/default/rfc/a');
    expect(screen.getByRole('link', { name: 'b' })).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'See all decisions' }),
    ).toHaveAttribute('href', '/decisions/explore');
    expect(queryEntities).toHaveBeenCalledWith(
      expect.objectContaining({
        filter: { kind: ['ADR', 'RFC'], 'spec.statusCategory': 'open' },
        limit: 6,
      }),
    );
    await expectNoA11yViolations(container);
  });

  it('says so when nothing is waiting, and when the catalog fails', async () => {
    await renderWith(<OpenProposalsWidget />, makeApi(), [
      [
        catalogApiRef,
        { queryEntities: async () => ({ items: [], pageInfo: {} }) },
      ],
    ]);
    expect(
      await screen.findByText('Nothing is waiting for a decision.'),
    ).toBeInTheDocument();
  });

  it('shows the error when the catalog fails', async () => {
    await renderWith(<OpenProposalsWidget />, makeApi(), [
      [
        catalogApiRef,
        {
          queryEntities: async () => {
            throw new Error('down');
          },
        },
      ],
    ]);
    expect(await screen.findByRole('alert')).toHaveTextContent('down');
  });
});

describe('DecisionHealthWidget', () => {
  it('T-FE-HOME-2 shows the headline figures with a link to the dashboard, with no accessibility violations', async () => {
    const { container } = await renderWith(
      <DecisionHealthWidget />,
      makeApi({ dashboard: async () => ({ kpis } as never) }),
    );
    expect(await screen.findByText('15')).toBeInTheDocument();
    expect(screen.getByText('1 stale')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Open the dashboard' }),
    ).toHaveAttribute('href', '/decisions/dashboard');
    await expectNoA11yViolations(container);
  });

  it('shows the error when the figures cannot be loaded', async () => {
    await renderWith(<DecisionHealthWidget />, makeApi());
    expect(await screen.findByRole('alert')).toHaveTextContent('not stubbed');
  });
});
