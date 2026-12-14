import { fireEvent, screen, within } from '@testing-library/react';
import { useLocation } from 'react-router-dom';
import type { AttentionPage } from '../api/types';
import { AttentionTab } from './AttentionTab';
import { expectNoA11yViolations, makeApi, renderWith } from '../testUtils';

const Where = () => <output data-testid="where">{useLocation().search}</output>;
const page = (rank: AttentionPage['rank'] = 'checks'): AttentionPage => ({
  items: [],
  total: 0,
  considered: 1,
  unranked: 0,
  rank,
});
const show = (route = '/?tab=attention', over = {}) => {
  const attention = jest.fn(
    async (o: { kind: string; rank?: AttentionPage['rank'] }) =>
      page(o.rank ?? 'checks'),
  );
  return {
    attention,
    ui: renderWith(
      <>
        <AttentionTab />
        <Where />
      </>,
      makeApi({ attention, ...over }),
      [],
      route,
    ),
  };
};

describe('AttentionTab', () => {
  it('T-FE-ATT-2 shows all four lists and says how the default ranking works', async () => {
    const { attention, ui } = show();
    const { container } = await ui;
    for (const name of ['ADRs', 'RFCs', 'Components', 'Services']) {
      expect(await screen.findByRole('heading', { name })).toBeInTheDocument();
    }
    expect(attention.mock.calls.map(c => c[0].kind).sort()).toEqual([
      'adr',
      'component',
      'rfc',
      'service',
    ]);
    expect(
      screen.getByText(/Ranked by how many checks fail/),
    ).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('T-FE-ATT-2 puts the organisation, rank and kind selects in the one Filters row (FE-DASH-6)', async () => {
    await show().ui;
    const groups = await screen.findAllByRole('group', { name: 'Filters' });
    expect(groups).toHaveLength(1);
    for (const label of ['Organisation', 'Rank by', 'Show'])
      expect(
        within(groups[0]).getByRole('combobox', { name: label }),
      ).toBeInTheDocument();
  });

  it('T-FE-ATT-6 says the ranking is an indicator and not a verdict', async () => {
    await show().ui;
    expect(
      await screen.findByText(
        'This is an indicator to read together with the item, not a verdict.',
      ),
    ).toBeVisible();
  });

  it('T-FE-ATT-2 takes the rank, the kind and the organisation from the address', async () => {
    const { attention, ui } = show(
      '/?tab=attention&rank=rules&kind=rfc&unit=fin',
      {
        orgUnits: async () => [{ id: 'fin', name: 'Fintech', type: 'org' }],
      },
    );
    await ui;
    await screen.findByRole('heading', { name: 'RFCs' });
    expect(screen.queryByRole('heading', { name: 'ADRs' })).toBeNull();
    expect(attention).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'rfc', rank: 'rules', unit: 'fin' }),
    );
    expect(
      screen.getByText(/Ranked by the first rule an item meets/),
    ).toBeVisible();
    expect(screen.getByLabelText('Rank by')).toHaveValue('rules');
    expect(screen.getByLabelText('Show')).toHaveValue('rfc');
  });

  it('T-FE-ATT-2 ignores a value in the address that it does not know', async () => {
    await show('/?tab=attention&rank=best&kind=nothing').ui;
    await screen.findByRole('heading', { name: 'ADRs' });
    expect(screen.getByRole('heading', { name: 'Services' })).toBeVisible();
    expect(screen.getByLabelText('Rank by')).toHaveValue('checks');
  });

  it('T-FE-ATT-2 shows the rank the backend chose when the address names none', async () => {
    const { ui } = show('/?tab=attention', {
      attention: async () => page('score'),
    });
    await ui;
    await screen.findByRole('heading', { name: 'ADRs' });
    expect(await screen.findByLabelText('Rank by')).toHaveValue('score');
    expect(screen.getByText(/Ranked by score, lowest first/)).toBeVisible();
  });

  it('T-FE-ATT-2 keeps a changed choice in the address, beside the tab, and removes one that is cleared', async () => {
    await show('/?tab=attention&unit=fin', {
      orgUnits: async () => [{ id: 'fin', name: 'Fintech', type: 'org' }],
    }).ui;
    await screen.findByRole('heading', { name: 'ADRs' });
    fireEvent.change(screen.getByLabelText('Rank by'), {
      target: { value: 'score' },
    });
    fireEvent.change(screen.getByLabelText('Show'), {
      target: { value: 'service' },
    });
    expect(screen.getByTestId('where').textContent).toBe(
      '?tab=attention&unit=fin&rank=score&kind=service',
    );
    fireEvent.change(screen.getByLabelText('Show'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Organisation'), {
      target: { value: '' },
    });
    expect(screen.getByTestId('where').textContent).toBe(
      '?tab=attention&rank=score',
    );
  });

  it('T-FE-ATT-2 offers Show more on a list of the full tab', async () => {
    const rows = [1, 2].map(n => ({
      ref: `adr:default/a${n}`,
      kind: 'adr' as const,
      title: `Rec ${n}`,
      rank: n,
      score: 50,
      failing: 1,
      reasons: [{ id: 'x', label: 'L', detail: 'D', points: 5 }],
    }));
    await show('/?tab=attention&kind=adr', {
      attention: async () => ({
        items: rows,
        total: 3,
        nextCursor: 'c',
        considered: 1,
  unranked: 0,
        rank: 'checks' as const,
      }),
    }).ui;
    const table = await screen.findByRole('table', {
      name: 'ADRs to fix first',
    });
    expect(within(table).getAllByRole('link')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Show more' })).toBeVisible();
  });
});
