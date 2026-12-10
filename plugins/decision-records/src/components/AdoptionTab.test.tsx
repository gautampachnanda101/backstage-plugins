import { fireEvent, screen, waitFor } from '@testing-library/react';
import { AdoptionTab } from './AdoptionTab';
import {
  exerciseTables,
  expectNoA11yViolations,
  makeApi,
  renderWith,
} from '../testUtils';

const kpis = {
  records: 15,
  averageHealth: 95,
  openProposals: 3,
  staleProposals: 1,
  mergedWithoutReview: 1,
  medianDaysToDecision: 3,
  componentsOwned: 6,
  componentsWithAdr: 4,
  coverage: 67,
  rfcToAdr: 100,
};
const data = (over = {}) => ({
  unit: '__all__',
  kpis,
  rows: [
    {
      unit: 'fintech',
      records: 9,
      coverage: 75,
      medianDaysToDecision: null,
      commentsPerRecord: 1.5,
      mergedWithoutReview: 0,
      averageHealth: 98,
    },
  ],
  templateMix: { 'madr-4-full': 12 },
  lifecycleMix: { 'adr-default': 12 },
  matrix: [{ from: 'payments', to: 'infra', count: 2 }],
  ...over,
});

describe('AdoptionTab', () => {
  it('shows coverage, per-organisation rows, template and lifecycle mix and cross-org links', async () => {
    const adoption = jest.fn(async () => data());
    const { container } = await renderWith(
      <AdoptionTab />,
      makeApi({
        adoption: adoption as never,
        orgUnits: async () => [
          { id: 'fintech', name: 'Fintech', type: 'sub-org' },
        ],
      }),
    );
    expect(
      await screen.findByRole('heading', { name: 'Coverage' }),
    ).toBeInTheDocument();
    // units are shown by name; one the list does not know falls back to its id
    expect(screen.getByRole('cell', { name: 'Fintech' })).toBeInTheDocument();
    expect(
      screen.getByRole('img', {
        name: 'madr-4-full is the largest group, with 12 of 12 records.',
      }),
    ).toBeInTheDocument();
    expect(screen.getByText('payments')).toBeInTheDocument();
    exerciseTables();
    await expectNoA11yViolations(container);
    fireEvent.change(screen.getByLabelText('Organisation'), {
      target: { value: 'fintech' },
    });
    await waitFor(() => expect(adoption).toHaveBeenLastCalledWith('fintech'));
  });

  it('explains empty states and failures', async () => {
    const { container } = await renderWith(
      <AdoptionTab />,
      makeApi({ adoption: async () => data({ rows: [], matrix: [] }) }),
    );
    expect(
      await screen.findByText('This organisation has no sub-organisations.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('No links cross organisation boundaries yet.'),
    ).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('reports errors and loading', async () => {
    let release: (v: unknown) => void = () => {};
    const slow = makeApi({
      adoption: () =>
        new Promise(r => {
          release = r as never;
        }) as never,
    });
    const view = await renderWith(<AdoptionTab />, slow);
    expect(screen.getByRole('status')).toHaveTextContent('Loading');
    release(data());
    await screen.findByRole('heading', { name: 'Coverage' });
    view.unmount();
    await renderWith(
      <AdoptionTab />,
      makeApi({
        adoption: async () => {
          throw new Error('nope');
        },
      }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('nope');
  });
});
