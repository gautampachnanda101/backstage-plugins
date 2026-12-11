import { fireEvent, screen, within } from '@testing-library/react';
import { useSearch } from '@backstage/plugin-search-react';
import { DecisionFacets } from './DecisionFacets';
import { expectNoA11yViolations, makeApi, renderWith } from '../testUtils';

jest.mock('@backstage/plugin-search-react', () => ({
  useSearch: jest.fn(),
}));

const state = (filters: object = {}, n = 7) => {
  const setFilters = jest.fn();
  (useSearch as jest.Mock).mockReturnValue({
    filters,
    setFilters,
    result: { value: { numberOfResults: n } },
  });
  return setFilters;
};
const render = () =>
  renderWith(<DecisionFacets className="x" />, makeApi({}));

describe('DecisionFacets', () => {
  it('T-SRCH-FE-2 offers the ten groups of the mockup, closed until opened, and passes axe', async () => {
    state();
    const { container } = await render();
    const titles = screen
      .getAllByRole('button', { expanded: false })
      .map(b => b.textContent);
    expect(titles).toEqual([
      'Kind and status',
      'Organisation and owner',
      'Template and tags',
      'Linked to',
      'Source',
      'Dates',
      'Git activity',
      'Health',
      'Diagrams',
      'Publishing',
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Kind and status' }));
    expect(
      screen.getByRole('button', { name: 'Kind and status' }),
    ).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('checkbox', { name: 'Accepted' })).toBeVisible();
    await expectNoA11yViolations(container);
  });

  it('T-SRCH-FE-2 a value toggles into the query filters and out again, and a boolean is a boolean', async () => {
    const set = state();
    await render();
    fireEvent.click(screen.getByRole('button', { name: 'Kind and status' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Accepted' }));
    expect(set.mock.calls[0][0]({})).toEqual({ statusCategory: ['accepted'] });
    expect(set.mock.calls[0][0]({ statusCategory: ['accepted', 'open'] })).toEqual(
      { statusCategory: ['open'] },
    );
    expect(set.mock.calls[0][0]({ statusCategory: ['accepted'] })).toEqual({});
    fireEvent.click(screen.getByRole('button', { name: 'Git activity' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Has an open pull request' }));
    expect(set.mock.calls[1][0]({})).toEqual({ openPr: true });
    expect(set.mock.calls[1][0]({ openPr: true })).toEqual({});
  });

  it('a typed value sets a text filter, and emptying the box clears it', async () => {
    const set = state({ owner: 'x' });
    await render();
    fireEvent.click(
      screen.getByRole('button', { name: 'Organisation and owner' }),
    );
    const owner = screen.getByRole('textbox', { name: 'Owner' });
    expect(owner).toHaveValue('x');
    fireEvent.change(owner, { target: { value: ' group:default/platform ' } });
    expect(set.mock.calls[0][0]({})).toEqual({
      owner: 'group:default/platform',
    });
    fireEvent.change(owner, { target: { value: '' } });
    expect(set.mock.calls[1][0]({ owner: 'x' })).toEqual({});
    expect(screen.getByRole('textbox', { name: 'Organisation' })).toHaveValue(
      '',
    );
  });

  it('T-SRCH-FE-2 shows each active filter as a chip with a remove button, and Clear all', async () => {
    const set = state({
      statusCategory: ['accepted', 'open'],
      openPr: true,
      owner: 'group:default/platform',
      unknownField: 'z',
    });
    const { container } = await render();
    const chips = screen.getByRole('list', { name: 'Active filters' });
    expect(within(chips).getAllByRole('listitem')).toHaveLength(5);
    expect(chips).toHaveTextContent('Status: Accepted');
    expect(chips).toHaveTextContent('Has an open pull request');
    expect(chips).toHaveTextContent('Owner: group:default/platform');
    expect(chips).toHaveTextContent('unknownField: z');
    fireEvent.click(
      screen.getByRole('button', { name: 'Remove filter Status: Accepted' }),
    );
    expect(
      set.mock.calls[0][0]({ statusCategory: ['accepted', 'open'] }),
    ).toEqual({ statusCategory: ['open'] });
    fireEvent.click(
      screen.getByRole('button', { name: 'Remove filter unknownField: z' }),
    );
    expect(set.mock.calls[1][0]({ unknownField: 'z', a: 1 })).toEqual({ a: 1 });
    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));
    expect(set.mock.calls[2][0]).toEqual({});
    await expectNoA11yViolations(container);
  });

  it('shows a value it has no label for as it is', async () => {
    state({ statusCategory: ['weird'] });
    await render();
    expect(screen.getByRole('list', { name: 'Active filters' })).toHaveTextContent(
      'Status: weird',
    );
  });

  it('says how many results match, in a live region, and shows no chips or Clear all without filters', async () => {
    state({}, 1);
    await render();
    expect(screen.getByRole('status')).toHaveTextContent('1 result');
    expect(screen.queryByRole('list', { name: 'Active filters' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Clear all' })).toBeNull();
  });

  it('says nothing about the count until the search has answered, and counts many', async () => {
    (useSearch as jest.Mock).mockReturnValue({
      filters: {},
      setFilters: jest.fn(),
      result: { loading: true },
    });
    const first = await render();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    first.unmount();
    state({}, 12);
    await render();
    expect(screen.getByRole('status')).toHaveTextContent('12 results');
  });
});
