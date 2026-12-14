import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { useLocation } from 'react-router-dom';
import { ExploreTab } from './ExploreTab';
import { expectNoA11yViolations, makeApi, renderWith } from '../testUtils';

const rec = (
  name: string,
  kind = 'ADR',
  extra: Record<string, unknown> = {},
) => ({
  apiVersion: 'decisions.backstage.io/v1alpha1',
  kind,
  metadata: {
    name,
    ...(extra.title ? { title: extra.title as string } : {}),
    ...(extra.repo
      ? {
          annotations: {
            'decisions.backstage.io/repo': extra.repo as string,
            'backstage.io/view-url':
              (extra.viewUrl as string | undefined) ??
              `https://${extra.repo}/blob/main/docs/adr/x.md`,
          },
        }
      : {}),
  },
  spec: {
    status: 'accepted',
    statusCategory: 'accepted',
    org: 'group:default/payments',
    owner: 'group:default/payments-team',
    template: 'madr',
    date: '2026-03-01',
    ...extra,
  },
});

const FACETS = {
  kind: [
    { value: 'ADR', count: 57 },
    { value: 'RFC', count: 22 },
  ],
  'spec.statusCategory': [
    { value: 'accepted', count: 50 },
    { value: 'open', count: 20 },
  ],
  'spec.org': [{ value: 'group:default/payments', count: 30 }],
  'spec.template': [{ value: 'madr', count: 40 }],
  'metadata.tags': [{ value: 'security', count: 9 }],
};

function catalog(pages: Array<{ items: unknown[]; nextCursor?: string }>) {
  let i = 0;
  return {
    queryEntities: jest.fn(async () => {
      const p = pages[Math.min(i++, pages.length - 1)];
      return {
        items: p.items,
        totalItems: 3,
        pageInfo: { nextCursor: p.nextCursor },
      };
    }),
    getEntityFacets: jest.fn(async () => ({ facets: FACETS })),
  };
}
const apis = (c: unknown) => [[catalogApiRef, c]] as const;

function Probe() {
  return <output data-testid="search">{useLocation().search}</output>;
}
const withProbe = (
  <>
    <ExploreTab />
    <Probe />
  </>
);
const search = () => screen.getByTestId('search').textContent;

describe('ExploreTab', () => {
  it('T-FE-VIS-11 lets the filters and the results stack when the screen is narrow, so nothing is cut off at 320 px', async () => {
    const { container } = await renderWith(<ExploreTab />, makeApi(), [
      ...apis(catalog([{ items: [] }])),
    ]);
    await screen.findByRole('heading', { name: 'Filters' });
    const layout = container.firstElementChild as HTMLElement;
    expect(layout.style.display).toBe('flex');
    expect(layout.style.flexWrap).toBe('wrap');
  });

  it('T-FE-EXP-5 the source is never a link unless its address is a web address, and a short repository name is shown as it is', async () => {
    const c = catalog([
      {
        items: [
          rec('a1', 'ADR', {
            repo: 'solo',
            viewUrl: 'ftp://files.example/x.md',
            location: 'service',
          }),
        ],
      },
    ]);
    await renderWith(<ExploreTab />, makeApi(), [...apis(c)]);
    expect(await screen.findByText('solo')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'solo' })).toBeNull();
  });

  it('T-FE-EXP-1 T-FE-EXP-5 T-FE-EXP-6 lists records with links, status, org, owner, template, source and updated date, with no accessibility violations', async () => {
    const c = catalog([
      {
        items: [
          // git says it last changed on 4 May; its own date is older
          rec('a1', 'ADR', {
            title: 'Use Postgres',
            repo: 'github.com/acme/architecture',
            location: 'central',
            activity: { lastCommitAt: '2026-05-04T10:00:00Z' },
          }),
          // no git activity (not collected): the record's own date is the best there is
          rec('a2', 'ADR', {
            date: '2026-02-01',
            repo: 'github.com/acme/payments-api',
            location: 'service',
          }),
          rec('r1', 'RFC', {
            org: undefined,
            owner: undefined,
            template: undefined,
            date: undefined,
            status: 'review',
            statusCategory: 'open',
          }),
        ],
      },
    ]);
    const { container } = await renderWith(<ExploreTab />, makeApi(), [
      ...apis(c),
    ]);
    expect(
      await screen.findByRole('link', { name: 'Use Postgres' }),
    ).toHaveAttribute('href', '/catalog/default/adr/a1');
    expect(screen.getByRole('link', { name: 'r1' })).toBeInTheDocument();
    expect(
      screen.getAllByText('Accepted', { selector: 'td span' }),
    ).toHaveLength(2);
    expect(
      screen.getByText('Review (Open)', { selector: 'td span' }),
    ).toBeInTheDocument();
    // Updated: the last commit in git, else the record's own date, else it says so (never just "none")
    expect(
      screen.getByText('2026-05-04', { selector: 'td time' }),
    ).toHaveAttribute('datetime', '2026-05-04T10:00:00Z');
    expect(
      screen.getByText('2026-02-01', { selector: 'td time' }),
    ).toBeInTheDocument();
    expect(screen.getByText('not recorded')).toBeInTheDocument();
    // Source: the repository (a link to the file) and where the record lives
    expect(
      screen.getByRole('link', { name: 'acme/architecture' }),
    ).toHaveAttribute(
      'href',
      'https://github.com/acme/architecture/blob/main/docs/adr/x.md',
    );
    // T-FE-A11Y-1: the link is underlined, not told from the text by colour alone
    expect(
      screen.getByRole('link', { name: 'acme/architecture' }).style
        .textDecoration,
    ).toBe('underline');
    expect(screen.getByText('central repository')).toBeInTheDocument();
    expect(screen.getByText('service repository')).toBeInTheDocument();
    expect(screen.getAllByText('unknown source').length).toBe(1);
    // Template: the template the record follows, or a plain statement that none was found
    expect(screen.getAllByText('madr', { selector: 'td span' }).length).toBe(2);
    expect(screen.getByText('no template')).toBeInTheDocument();
    expect(screen.getByText('none / none')).toBeInTheDocument();
    await expectNoA11yViolations(container);
    expect(c.queryEntities).toHaveBeenCalledWith(
      expect.objectContaining({
        filter: { kind: ['ADR', 'RFC'] },
        fields: expect.arrayContaining([
          'spec.activity.lastCommitAt',
          'spec.location',
          'metadata.annotations',
        ]),
        limit: 25,
        orderFields: [{ field: 'metadata.name', order: 'asc' }],
      }),
    );
  });

  it('T-FE-EXP-2 shows facet counts for kind, status, org, template and tags', async () => {
    const c = catalog([{ items: [rec('a1')] }]);
    await renderWith(
      <ExploreTab />,
      makeApi({
        orgUnits: async () => [
          { id: 'payments', name: 'Payments', type: 'team' },
        ],
      }),
      [...apis(c)],
    );
    expect(
      await screen.findByRole('checkbox', { name: 'ADR 57' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('checkbox', { name: 'RFC 22' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('checkbox', { name: 'Accepted 50' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('checkbox', { name: 'madr 40' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('checkbox', { name: 'security 9' }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen.getByRole('checkbox', { name: 'Payments 30' }),
      ).toBeInTheDocument(),
    );
    expect(c.getEntityFacets).toHaveBeenCalledWith({
      filter: { kind: ['ADR', 'RFC'] },
      facets: [
        'kind',
        'spec.statusCategory',
        'spec.org',
        'spec.template',
        'metadata.tags',
      ],
    });
  });

  it('T-FE-EXP-1 toggling facets changes the catalog query and the URL, and toggling off undoes it', async () => {
    const c = catalog([{ items: [rec('a1')] }]);
    await renderWith(withProbe, makeApi(), [...apis(c)]);
    fireEvent.click(await screen.findByRole('checkbox', { name: 'RFC 22' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Open 20' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'madr 40' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'security 9' }));
    fireEvent.click(
      screen.getByRole('checkbox', { name: 'group:default/payments 30' }),
    );
    await waitFor(() =>
      expect(c.queryEntities).toHaveBeenLastCalledWith(
        expect.objectContaining({
          filter: {
            kind: ['RFC'],
            'spec.statusCategory': ['open'],
            'spec.org': ['group:default/payments'],
            'spec.template': ['madr'],
            'metadata.tags': ['security'],
          },
        }),
      ),
    );
    expect(search()).toContain('kind=RFC');
    expect(search()).toContain('status=open');
    fireEvent.click(screen.getByRole('checkbox', { name: 'RFC 22' }));
    await waitFor(() => expect(search()).not.toContain('kind=RFC'));
  });

  it('T-FE-EXP-3 restores filters, search and sort from the URL, and shows them as removable chips', async () => {
    const c = catalog([{ items: [rec('a1')] }]);
    await renderWith(
      withProbe,
      makeApi(),
      [...apis(c)],
      '/?kind=ADR&status=accepted&q=postgres&sort=dated',
    );
    await screen.findByText('a1');
    expect(c.queryEntities).toHaveBeenCalledWith(
      expect.objectContaining({
        filter: { kind: ['ADR'], 'spec.statusCategory': ['accepted'] },
        fullTextFilter: {
          term: 'postgres',
          fields: [
            'metadata.title',
            'metadata.name',
            'metadata.description',
            'metadata.tags',
          ],
        },
        orderFields: [{ field: 'spec.date', order: 'desc' }],
      }),
    );
    expect(screen.getByRole('checkbox', { name: 'ADR 57' })).toBeChecked();
    const chips = screen.getByRole('list', { name: 'Active filters' });
    expect(within(chips).getAllByRole('listitem')).toHaveLength(3);
    fireEvent.click(
      within(chips).getByRole('button', { name: 'Remove filter Kind: ADR' }),
    );
    await waitFor(() => expect(search()).not.toContain('kind='));
  });

  it('T-FE-EXP-1 searches only when submitted, and sorts', async () => {
    const c = catalog([{ items: [rec('a1')] }]);
    await renderWith(withProbe, makeApi(), [...apis(c)]);
    await screen.findByText('a1');
    fireEvent.change(screen.getByLabelText('Search decisions'), {
      target: { value: 'postgres' },
    });
    expect(c.queryEntities).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() =>
      expect(c.queryEntities).toHaveBeenLastCalledWith(
        expect.objectContaining({
          fullTextFilter: expect.objectContaining({ term: 'postgres' }),
        }),
      ),
    );
    expect(search()).toContain('q=postgres');
    fireEvent.change(screen.getByLabelText('Sort'), {
      target: { value: 'dated' },
    });
    await waitFor(() =>
      expect(c.queryEntities).toHaveBeenLastCalledWith(
        expect.objectContaining({
          orderFields: [{ field: 'spec.date', order: 'desc' }],
        }),
      ),
    );
    expect(search()).toContain('sort=dated');
    fireEvent.change(screen.getByLabelText('Search decisions'), {
      target: { value: '' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => expect(search()).not.toContain('q='));
  });

  it('removes the search chip, falls back to the default sort for an unknown one, and shows unknown status values as they are', async () => {
    const c = catalog([{ items: [rec('a1')] }]);
    c.getEntityFacets.mockResolvedValue({
      facets: {
        ...FACETS,
        'spec.statusCategory': [{ value: 'paused', count: 1 }],
      },
    });
    await renderWith(withProbe, makeApi(), [...apis(c)], '/?q=zzz&sort=bogus');
    expect(
      await screen.findByRole('checkbox', { name: 'paused 1' }),
    ).toBeInTheDocument();
    expect(c.queryEntities).toHaveBeenCalledWith(
      expect.objectContaining({
        orderFields: [{ field: 'metadata.name', order: 'asc' }],
      }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Remove filter Search: zzz' }),
    );
    await waitFor(() => expect(search()).not.toContain('q='));
  });

  it('T-FE-EXP-4 sorts by name unless asked otherwise, and says that sorting by date leaves out undated records', async () => {
    const c = catalog([{ items: [rec('a1')] }]);
    await renderWith(<ExploreTab />, makeApi(), [...apis(c)]);
    await screen.findByText('a1');
    expect(screen.getByLabelText('Sort')).toHaveValue('name');
    expect(
      screen.getByRole('option', {
        name: 'Decision date (dated records only)',
      }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Number' })).toBeNull();
  });

  it('pages with a cursor and appends results', async () => {
    const c = catalog([
      { items: [rec('a1')], nextCursor: 'c2' },
      { items: [rec('a2')] },
    ]);
    await renderWith(<ExploreTab />, makeApi(), [...apis(c)]);
    fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));
    expect(await screen.findByText('a2')).toBeInTheDocument();
    expect(screen.getByText('a1')).toBeInTheDocument();
    expect(c.queryEntities).toHaveBeenLastCalledWith(
      expect.objectContaining({ cursor: 'c2' }),
    );
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });

  it('T-FE-COV-6 explains an empty result with a reset button and no link to a screen that does not exist, and reset clears the URL', async () => {
    const c = catalog([{ items: [] }]);
    await renderWith(withProbe, makeApi(), [...apis(c)], '/?kind=RFC&q=zzz');
    expect(
      await screen.findByText('No decisions match these filters'),
    ).toBeInTheDocument();
    // the propose screen is not built, so nothing may link to it
    expect(
      screen.queryByRole('link', { name: 'Record a new decision' }),
    ).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
    await waitFor(() => expect(search()).toBe(''));
  });

  it('keeps the other query parameters when it changes a filter', async () => {
    const c = catalog([{ items: [rec('a1')] }]);
    await renderWith(withProbe, makeApi(), [...apis(c)], '/?tab=explore');
    fireEvent.click(await screen.findByRole('checkbox', { name: 'ADR 57' }));
    await waitFor(() => expect(search()).toContain('tab=explore'));
    expect(search()).toContain('kind=ADR');
  });

  it('explains failures to load records or facets', async () => {
    await renderWith(<ExploreTab />, makeApi(), [
      ...apis({
        queryEntities: async () => {
          throw new Error('catalog down');
        },
        getEntityFacets: async () => {
          throw new Error('facets down');
        },
      }),
    ]);
    expect(await screen.findByText(/catalog down/)).toBeInTheDocument();
    expect(await screen.findByText(/facets down/)).toBeInTheDocument();
  });

  it('ignores answers that arrive after the tab was left', async () => {
    let resolve: (v: unknown) => void = () => {};
    let reject: (e: Error) => void = () => {};
    let resolveFacets: (v: unknown) => void = () => {};
    let rejectFacets: (e: Error) => void = () => {};
    const first = await renderWith(<ExploreTab />, makeApi(), [
      ...apis({
        queryEntities: () =>
          new Promise(r => {
            resolve = r;
          }),
        getEntityFacets: () =>
          new Promise(r => {
            resolveFacets = r;
          }),
      }),
    ]);
    first.unmount();
    resolve({ items: [], totalItems: 0, pageInfo: {} });
    resolveFacets({ facets: FACETS });
    const second = await renderWith(<ExploreTab />, makeApi(), [
      ...apis({
        queryEntities: () =>
          new Promise((_, r) => {
            reject = r;
          }),
        getEntityFacets: () =>
          new Promise((_, r) => {
            rejectFacets = r;
          }),
      }),
    ]);
    second.unmount();
    reject(new Error('late'));
    rejectFacets(new Error('late facets'));
    await Promise.resolve();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
