import { act, fireEvent, screen, within } from '@testing-library/react';
import { RepositoryTab } from './RepositoryTab';
import { expectNoA11yViolations, makeApi, renderWith } from '../testUtils';

const base = {
  collectedAt: '2026-12-01T00:00:00.000Z',
  headSha: 'h',
  windowDays: 90,
  pullRequests: { openPullRequests: 2, mergedPerWeek: 1.5 },
  branches: {
    staleBranchCount: 1,
    unmergedBranchCount: 3,
    commitsPerWeek: 4,
    changedFilesPerWeek: 9,
  },
  ownership: { activeAuthors: 3, hasCatalogOwner: true },
};

const rich = {
  name: 'svc-a',
  namespace: 'default',
  owner: 'group:default/t',
  component: 'component:default/svc-a',
  insights: {
    ...base,
    pullRequests: {
      ...base.pullRequests,
      medianHoursToFirstReview: 6,
      medianReviewHours: 4,
      medianHoursToMerge: 14,
    },
    ci: { defaultBranchCiPassing: true, ciPassRatePercent: 92 },
    ownership: { ...base.ownership, busFactor: 2, topAuthorSharePercent: 45 },
    hotspots: [
      { path: 'src/a.ts', changes: 9, bytes: 100 },
      { path: 'src/b.ts', changes: 2, bytes: 100 },
    ],
  },
};
const sparse = {
  name: 'svc-b',
  namespace: 'default',
  owner: 'unknown',
  component: 'component:default/svc-b',
  insights: {
    ...base,
    ownership: { ...base.ownership, busFactor: 1 },
  },
};
const quiet = {
  ...sparse,
  name: 'svc-c',
  component: 'component:default/svc-c',
  insights: {
    ...base,
    ownership: { activeAuthors: 0, hasCatalogOwner: false },
  },
};

const page = (items: unknown[], nextCursor?: string) => ({
  items,
  total: items.length,
  ...(nextCursor ? { nextCursor } : {}),
});

const open = (rows: unknown[], over: object = {}) =>
  renderWith(
    <RepositoryTab />,
    makeApi({
      repositories: async () => page(rows) as never,
      about: async () => ({ dataSource: 'scm' as const, showLogins: true }),
      ...over,
    }),
  );

describe('RepositoryTab', () => {
  it('T-FE-VIS-9 shows the lead time, the bus factor and the hotspots of one repository, and the comparison of all of them, each with a text form', async () => {
    const { container } = await open([rich, sparse]);
    expect(
      await screen.findByRole('heading', { name: 'Pull request lead time' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'CI pass rate by repository' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Commits per week by repository' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Bus factor' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Hotspots' }),
    ).toBeInTheDocument();
    const legend = screen.getByRole('list', { name: 'Segments' });
    expect(
      within(legend)
        .getAllByRole('listitem')
        .map(l => l.textContent),
    ).toEqual([
      'Waiting for a first review: 6 hours (43%)',
      'In review: 4 hours (29%)',
      'Waiting to merge: 4 hours (29%)',
    ]);
    expect(screen.getByText('2 of 5')).toBeInTheDocument();
    expect(
      screen.getByText(/File size stands in for complexity/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('table', { name: 'All repositories' }),
    ).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('T-FE-VIS-7 says "not enough data" for what a repository has no facts for, and the bar chart table shows it too', async () => {
    await open([rich, sparse]);
    await screen.findByRole('heading', { name: 'Bus factor' });
    fireEvent.change(screen.getByLabelText('Repository'), {
      target: { value: 'svc-b' },
    });
    expect(screen.getByText('1 of 5')).toBeInTheDocument();
    expect(
      screen.getByText(/One person wrote half of the commits/),
    ).toBeInTheDocument();
    const legend = screen.getByRole('list', { name: 'Segments' });
    expect(legend).toHaveTextContent('not enough data');
    expect(
      screen.getByText(/No file changed in the newest commits/),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Show data table' })[0],
    );
    expect(
      screen.getByRole('table', { name: 'CI pass rate by repository' }),
    ).toHaveTextContent('svc-b');
  });

  it('T-FE-VIS-7 says there were no commits when a repository has no authors in the window', async () => {
    await open([quiet]);
    expect(
      await screen.findByText('not enough data', { selector: 'strong' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/No commits in the last 90 days/),
    ).toBeInTheDocument();
  });

  it('T-FE-VIS-9 explains the comparison charts and says the facts are not a trend', async () => {
    await open([rich]);
    await screen.findByRole('heading', { name: 'Bus factor' });
    expect(
      screen.getByText(/latest facts of each repository/i),
    ).toBeInTheDocument();
  });

  it('T-FE-VIS-9 states who has the best pass rate, or that no repository has one', async () => {
    const { unmount } = await open([rich, sparse]);
    expect(
      await screen.findByText('svc-a has the highest CI pass rate, 92%.', {
        selector: 'p',
      }),
    ).toBeInTheDocument();
    unmount();
    const lower = {
      ...rich,
      name: 'svc-d',
      insights: {
        ...rich.insights,
        ci: { defaultBranchCiPassing: true, ciPassRatePercent: 50 },
      },
    };
    const { unmount: unmount2 } = await open([lower, rich, lower]);
    expect(
      await screen.findAllByText('svc-a has the highest CI pass rate, 92%.', {
        selector: 'p',
      }),
    ).not.toHaveLength(0);
    unmount2();
    await open([sparse]);
    expect(
      await screen.findByText('No repository has a CI pass rate yet.', {
        selector: 'p',
      }),
    ).toBeInTheDocument();
  });

  it('T-FE-VIS-9 says there are no repository facts yet when the catalog has none', async () => {
    await open([]);
    expect(
      await screen.findByText(/No repository facts yet/),
    ).toBeInTheDocument();
  });

  it('T-FE-VIS-9 shows the error when the facts cannot be loaded', async () => {
    await open([], {
      repositories: async () => {
        throw new Error('down');
      },
    });
    expect(
      await screen.findByText(/Could not load repository insights: down/),
    ).toBeInTheDocument();
  });

  it('T-FE-VIS-9 loads the next page when asked', async () => {
    const repositories = jest
      .fn()
      .mockResolvedValueOnce(page([rich], 'c2'))
      .mockResolvedValueOnce(page([sparse]));
    await open([], { repositories });
    await screen.findByRole('heading', { name: 'Bus factor' });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    });
    expect(repositories).toHaveBeenLastCalledWith({ cursor: 'c2', limit: 25 });
    expect(
      await within(
        screen.getByRole('table', { name: 'All repositories' }),
      ).findByText('svc-b'),
    ).toBeInTheDocument();
  });
});
