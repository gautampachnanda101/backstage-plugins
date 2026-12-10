import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { DataTable } from './ui';

interface Row {
  name: string;
  score: number;
}
const rows: Row[] = [
  { name: 'Beta', score: 9 },
  { name: 'Alpha', score: 10 },
  { name: 'Gamma', score: 2 },
];
const columns = [
  { id: 'name', label: 'Name', value: (r: Row) => r.name },
  { id: 'score', label: 'Score', numeric: true, value: (r: Row) => r.score },
];
const table = (extra: object = {}) => (
  <DataTable
    caption="Things"
    columns={columns}
    rows={rows}
    rowKey={r => r.name}
    {...extra}
  />
);
const names = () =>
  within(screen.getAllByRole('table')[0])
    .getAllByRole('row')
    .slice(1)
    .map(r => within(r).getAllByRole('cell')[0].textContent);

describe('DataTable', () => {
  it('T-FE-TBL-1 sorts by a column, flips on a second press, sorts numbers as numbers and announces it', async () => {
    const { container } = render(table());
    expect(names()).toEqual(['Beta', 'Alpha', 'Gamma']);
    await userEvent.click(screen.getByRole('button', { name: /Score/ }));
    expect(names()).toEqual(['Gamma', 'Beta', 'Alpha']);
    expect(screen.getByRole('columnheader', { name: /Score/ })).toHaveAttribute(
      'aria-sort',
      'ascending',
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      'Sorted by Score, ascending',
    );
    await userEvent.click(screen.getByRole('button', { name: /Score/ }));
    expect(names()).toEqual(['Alpha', 'Beta', 'Gamma']);
    expect(screen.getByRole('columnheader', { name: /Score/ })).toHaveAttribute(
      'aria-sort',
      'descending',
    );
    await userEvent.click(screen.getByRole('button', { name: /Name/ }));
    expect(names()).toEqual(['Alpha', 'Beta', 'Gamma']);
    expect(screen.getByRole('columnheader', { name: /Score/ })).toHaveAttribute(
      'aria-sort',
      'none',
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it('T-FE-TBL-1 starts in the order given, or in the default sort when one is named', () => {
    render(table({ defaultSort: { id: 'score', descending: true } }));
    expect(names()).toEqual(['Alpha', 'Beta', 'Gamma']);
    expect(screen.getByRole('columnheader', { name: /Score/ })).toHaveAttribute(
      'aria-sort',
      'descending',
    );
  });

  it('T-FE-TBL-2 filters by search, says N of M, clears, and says when nothing matches', async () => {
    const { container } = render(table());
    const box = screen.getByRole('searchbox', { name: 'Search Things' });
    await userEvent.type(box, 'ALP');
    expect(names()).toEqual(['Alpha']);
    expect(screen.getByRole('status')).toHaveTextContent('1 of 3 rows shown');
    await userEvent.clear(box);
    await userEvent.type(box, 'zzz');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByText('No row matches “zzz”.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(box).toHaveValue('');
    expect(names()).toHaveLength(3);
    expect(screen.queryByRole('button', { name: 'Clear search' })).toBeNull();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('T-FE-TBL-3 says that sorting and searching cover only the loaded rows when more can be loaded', () => {
    render(table({ more: true }));
    expect(
      screen.getByText(/only the 3 rows loaded so far/),
    ).toBeInTheDocument();
  });

  it('T-FE-TBL-3 says nothing of the kind when everything is loaded', () => {
    render(table());
    expect(screen.queryByText(/loaded so far/)).toBeNull();
  });
});
