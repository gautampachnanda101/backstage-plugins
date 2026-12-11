import { screen, within } from '@testing-library/react';
import { BeforeAfter } from './BeforeAfter';
import { expectNoA11yViolations, makeApi, renderWith } from '../testUtils';
import type { RepositoryFacts } from '../api/types';

const week = (monday: string, merged: number, hours?: number) => ({
  week: monday,
  merged,
  ...(hours === undefined ? {} : { medianHoursToMerge: hours }),
});

const facts = (name: string, weekly: ReturnType<typeof week>[]) =>
  ({
    name,
    insights: { pullRequests: { weekly } },
  } as unknown as RepositoryFacts);

// Mondays from 2000-01-03, 12 weeks: far enough in the past that every week but none is "current"
const mondays = Array.from({ length: 12 }, (_, i) =>
  new Date(Date.parse('2000-01-03') + i * 7 * 86_400_000)
    .toISOString()
    .slice(0, 10),
);
const series = mondays.map((m, i) => week(m, i < 6 ? 2 : 4, i < 6 ? 40 : 20));

const show = (
  subjects: Array<{ name: string; key: string }>,
  repository: (n: string) => Promise<RepositoryFacts>,
  decidedOn = '2000-02-16', // Wednesday of the week of 2000-02-14 (index 6)
) =>
  renderWith(
    <BeforeAfter subjects={subjects} decidedOn={decidedOn} />,
    makeApi({ repository }),
  );

describe('BeforeAfter', () => {
  it('T-FE-BA-1 shows the figures before and after as a table and as a sentence, with the caution, and no accessibility violations', async () => {
    const { container } = await show(
      [{ name: 'checkout-web', key: 'github.com/acme/checkout-web' }],
      async () => facts('checkout-web', series),
    );
    expect(
      await screen.findByRole('heading', { name: 'Before and after' }),
    ).toBeInTheDocument();
    const table = await screen.findByRole('table', {
      name: 'Pull requests before and after the decision',
    });
    const cells = within(table)
      .getAllByRole('cell')
      .map(c => c.textContent);
    expect(cells).toEqual([
      'github.com/acme/checkout-web',
      '5',
      '2',
      '4',
      '40',
      '20',
    ]);
    expect(
      screen.getByText(
        /Pull requests merged a week: 2 before, 4 after, up 100%/,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/does not show that the decision caused the change/),
    ).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('T-FE-BA-2 says so when there is not enough history or the figures are not available, and counts repositories beyond five', async () => {
    const subjects = Array.from({ length: 7 }, (_, i) => ({
      name: `r${i}`,
      key: `github.com/acme/r${i}`,
    }));
    await show(subjects, async name => {
      if (name === 'r0') return Promise.reject(new Error('404'));
      if (name === 'r1') return facts(name, series.slice(0, 3));
      return facts(name, series);
    });
    expect(
      await screen.findByText(
        'The figures for this repository are not available.',
      ),
    ).toBeInTheDocument(); // in the table
    expect(
      screen
        .getAllByRole('listitem')
        .some(li =>
          /acme\/r0: The figures for this repository are not available\./.test(
            li.textContent ?? '',
          ),
        ),
    ).toBe(true); // and in the text list
    expect(screen.getAllByText(/^Not enough history:/).length).toBeGreaterThan(
      0,
    );
    expect(screen.getByText('and 2 more repositories')).toBeInTheDocument();
    expect(screen.queryByText('github.com/acme/r6')).not.toBeInTheDocument();
  });

  it('shows nothing when there is no repository, and says "not enough data" for a figure that is missing', async () => {
    const { container } = await show([], async () =>
      Promise.reject(new Error()),
    );
    expect(container).toBeEmptyDOMElement();
    await show([{ name: 'x', key: 'github.com/acme/x' }], async () =>
      facts(
        'x',
        mondays.map(m => week(m, 1)),
      ),
    );
    expect(await screen.findAllByText('not enough data')).toHaveLength(2);
  });
});
