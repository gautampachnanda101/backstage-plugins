import { identityApiRef } from '@backstage/core-plugin-api';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { useSearch } from '@backstage/plugin-search-react';
import { DecisionFacets } from './DecisionFacets';
import { expectNoA11yViolations, makeApi, renderWith } from '../testUtils';

jest.mock('@backstage/plugin-search-react', () => ({
  useSearch: jest.fn(),
}));

const setters = { setTerm: jest.fn(), setTypes: jest.fn() };
const state = (filters: object = {}, n = 7) => {
  const setFilters = jest.fn();
  (useSearch as jest.Mock).mockReturnValue({
    filters,
    setFilters,
    term: 'kafka',
    types: ['adr'],
    ...setters,
    result: { value: { numberOfResults: n } },
  });
  return setFilters;
};
const me = [
  identityApiRef,
  { getBackstageIdentity: async () => ({ userEntityRef: 'user:default/ada' }) },
] as const;
const render = (api = makeApi({})) =>
  renderWith(<DecisionFacets className="x" />, api, [me]);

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

  it('T-SRCH-FE-8 each group header has a chevron that turns when it opens and that assistive technology skips, and every button is at least 44 px tall', async () => {
    state({ kind: ['adr'] });
    await render();
    const header = screen.getByRole('button', { name: 'Kind and status' });
    const chevron = header.querySelector('svg') as SVGElement;
    expect(chevron).toHaveAttribute('aria-hidden', 'true');
    const closed = chevron.style.transform;
    fireEvent.click(header);
    expect(header.querySelector('svg')!.style.transform).not.toBe(closed);
    expect(header).toHaveAccessibleName('Kind and status');
    for (const b of screen.getAllByRole('button')) {
      expect(parseInt(b.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
    }
  });

  it('T-SRCH-FE-2 a value toggles into the query filters and out again, and a boolean is a boolean', async () => {
    const set = state();
    await render();
    fireEvent.click(screen.getByRole('button', { name: 'Kind and status' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Accepted' }));
    expect(set.mock.calls[0][0]({})).toEqual({ statusCategory: ['accepted'] });
    expect(
      set.mock.calls[0][0]({ statusCategory: ['accepted', 'open'] }),
    ).toEqual({ statusCategory: ['open'] });
    expect(set.mock.calls[0][0]({ statusCategory: ['accepted'] })).toEqual({});
    fireEvent.click(screen.getByRole('button', { name: 'Git activity' }));
    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Has an open pull request' }),
    );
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
    expect(
      screen.getByRole('list', { name: 'Active filters' }),
    ).toHaveTextContent('Status: weird');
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

  const mine = {
    id: 's1',
    ownerRef: 'user:default/ada',
    name: 'My Kafka',
    shared: false,
    query: { term: 'kafka', types: ['adr'], filters: { openPr: true } },
  };
  const theirs = {
    id: 's2',
    ownerRef: 'user:default/bob',
    name: 'Bob shared',
    shared: true,
    query: { filters: { statusCategory: ['open'] } },
  };

  const bare = {
    id: 's3',
    ownerRef: 'user:default/bob',
    name: 'Everything',
    shared: true,
    query: {},
  };

  it('T-SRCH-FE-3 saves the search as the page holds it, under the name given, and lists it', async () => {
    state({ openPr: true });
    const save = jest.fn(async (s: any) => ({ ...mine, ...s, id: 's9' }));
    const list = jest
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([mine]);
    const { container } = await render(
      makeApi({ savedSearches: { list, save, remove: async () => {} } }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save search' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), {
      target: { value: ' Kafka proposals ' },
    });
    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Share with everyone' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith({
        name: 'Kafka proposals',
        query: { term: 'kafka', types: ['adr'], filters: { openPr: true } },
        shared: true,
      }),
    );
    expect(
      await screen.findByRole('button', { name: 'My Kafka' }),
    ).toBeVisible();
    expect(screen.queryByRole('textbox', { name: 'Name' })).toBeNull();
    await expectNoA11yViolations(container);
  });

  it('T-SRCH-FE-3 will not save without a name, and says when saving fails', async () => {
    state();
    const save = jest.fn().mockRejectedValue(new Error('too many'));
    await render(
      makeApi({
        savedSearches: { list: async () => [], save, remove: async () => {} },
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save search' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(save).not.toHaveBeenCalled();
    expect(await screen.findByRole('alert')).toHaveTextContent('name');
    fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), {
      target: { value: 'x' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('too many');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('textbox', { name: 'Name' })).toBeNull();
  });

  it("T-SRCH-FE-3 runs a saved search, and offers delete only for the reader's own", async () => {
    const set = state();
    const remove = jest.fn(async () => {});
    const list = jest
      .fn()
      .mockResolvedValueOnce([mine, theirs, bare])
      .mockResolvedValueOnce([theirs]);
    await render(makeApi({ savedSearches: { list, save: jest.fn(), remove } }));
    fireEvent.click(await screen.findByRole('button', { name: 'Bob shared' }));
    expect(set).toHaveBeenCalledWith({ statusCategory: ['open'] });
    expect(setters.setTerm).toHaveBeenLastCalledWith('');
    expect(setters.setTypes).toHaveBeenLastCalledWith([]);
    expect(
      screen.queryByRole('button', { name: 'Delete saved search Bob shared' }),
    ).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Everything' }));
    expect(set).toHaveBeenLastCalledWith({});
    fireEvent.click(screen.getByRole('button', { name: 'My Kafka' }));
    expect(setters.setTerm).toHaveBeenLastCalledWith('kafka');
    expect(setters.setTypes).toHaveBeenLastCalledWith(['adr']);
    fireEvent.click(
      screen.getByRole('button', { name: 'Delete saved search My Kafka' }),
    );
    await waitFor(() => expect(remove).toHaveBeenCalledWith('s1'));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'My Kafka' })).toBeNull(),
    );
  });

  it('says when the saved searches cannot be read', async () => {
    state();
    await render(
      makeApi({
        savedSearches: {
          list: () => Promise.reject(new Error('offline')),
          save: jest.fn(),
          remove: jest.fn(),
        },
      }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('offline');
  });
});
