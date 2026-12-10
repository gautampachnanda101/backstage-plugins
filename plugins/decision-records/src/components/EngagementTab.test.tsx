import { act, fireEvent, screen, within } from '@testing-library/react';
import { EngagementTab } from './EngagementTab';
import {
  exerciseTables,
  expectNoA11yViolations,
  makeApi,
  renderWith,
} from '../testUtils';
import type { Contributor, EngagementRow } from '../api/types';

const row = (n: number, over: Partial<EngagementRow> = {}): EngagementRow => ({
  ref: `adr:default/a${n}`,
  kind: 'ADR',
  title: `Record ${n}`,
  pullRequests: [],
  comments: 10 - n,
  commenters: 1,
  reviewers: 1,
  approvals: 1,
  participants: 2,
  hoursToFirstReview: 3.5,
  unresolvedThreads: 0,
  ...over,
});

const people: Contributor[] = [
  {
    id: 'aaa',
    name: 'Ada Lovelace',
    comments: 9,
    reviews: 3,
    approvals: 2,
    records: 4,
  },
  {
    id: 'bbb',
    label: 'Unmapped person 1a2b3c4d',
    comments: 2,
    reviews: 1,
    approvals: 0,
    records: 1,
  },
];

const apiWith = (over = {}) =>
  makeApi({
    engagement: (async ({ cursor }: { cursor?: string }) =>
      cursor
        ? { items: [row(3, { hoursToFirstReview: undefined })], total: 3 }
        : { items: [row(1), row(2)], total: 3, nextCursor: 'c2' }) as never,
    contributors: async () => ({ items: people, total: 2 }),
    ...over,
  });

describe('EngagementTab', () => {
  it('T-MET-ENG-8 lists records by engagement with links, loads more, and passes axe', async () => {
    const { container } = await renderWith(<EngagementTab />, apiWith());
    const table = await screen.findByRole('table', {
      name: 'Showing 2 of 3 records',
    });
    expect(
      within(table).getByRole('link', { name: 'Record 1' }),
    ).toHaveAttribute('href', '/catalog/default/adr/a1');
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(
      await screen.findByRole('table', { name: 'Showing 3 of 3 records' }),
    ).toHaveTextContent('n/a');
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
    exerciseTables();
    await expectNoA11yViolations(container);
  });

  it('T-MET-ENG-8 shows top contributors as a chart and a table, and says names are hidden', async () => {
    await renderWith(<EngagementTab />, apiWith());
    const table = await screen.findByRole('table', {
      name: 'Top contributors',
    });
    expect(table).toHaveTextContent('Ada Lovelace');
    expect(table).toHaveTextContent('Unmapped person 1a2b3c4d');
    expect(
      screen.getByRole('img', { name: /Ada Lovelace is the largest group/ }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Names are hidden/)).toBeInTheDocument();
  });

  it('T-MET-ENG-8 re-queries when the sort or the organisation changes', async () => {
    const engagement = jest.fn(async () => ({ items: [row(1)], total: 1 }));
    await renderWith(
      <EngagementTab />,
      apiWith({
        engagement,
        orgUnits: async () => [{ id: 'payments', name: 'Payments' }],
      }),
    );
    await screen.findByRole('table', { name: 'Showing 1 of 1 records' });
    fireEvent.change(screen.getByLabelText('Sort by'), {
      target: { value: 'participants' },
    });
    fireEvent.change(await screen.findByLabelText('Organisation'), {
      target: { value: 'payments' },
    });
    await screen.findByRole('table', { name: 'Showing 1 of 1 records' });
    expect(engagement).toHaveBeenLastCalledWith(
      expect.objectContaining({ sort: 'participants', unit: 'payments' }),
    );
  });

  it('T-MET-ENG-8 says so when nothing matches, and when a list cannot be loaded', async () => {
    await renderWith(
      <EngagementTab />,
      apiWith({
        engagement: async () => ({ items: [], total: 0 }),
        contributors: async () => Promise.reject(new Error('down')),
      }),
    );
    expect(await screen.findByText('No records match.')).toBeInTheDocument();
    expect(
      await screen.findByText(/Top contributors are not available: down/),
    ).toBeInTheDocument();
  });

  it('T-MET-ENG-8 shows an error when engagement cannot be loaded, and no names notice when all are named', async () => {
    await renderWith(
      <EngagementTab />,
      apiWith({
        engagement: async () => Promise.reject(new Error('boom')),
        contributors: async () => ({ items: [people[0]], total: 1 }),
      }),
    );
    expect(
      await screen.findByText(/Could not load engagement: boom/),
    ).toBeInTheDocument();
    await screen.findByRole('table', { name: 'Top contributors' });
    expect(screen.queryByText(/Names are hidden/)).toBeNull();
  });

  it('T-MET-ENG-8 shows an empty contributors list as a sentence', async () => {
    await renderWith(
      <EngagementTab />,
      apiWith({ contributors: async () => ({ items: [], total: 0 }) }),
    );
    expect(
      await screen.findByText('No one has reviewed or commented yet.'),
    ).toBeInTheDocument();
  });
  it('T-MET-ENG-8 ignores a late answer for a selection that has been replaced', async () => {
    let late!: (v: unknown) => void;
    let lateFail!: (e: Error) => void;
    const engagement = jest
      .fn()
      .mockImplementationOnce(() => new Promise(r => (late = r)))
      .mockImplementationOnce(() => new Promise((_r, rej) => (lateFail = rej)))
      .mockImplementation(async () => ({ items: [row(5)], total: 1 }));
    await renderWith(
      <EngagementTab />,
      apiWith({
        engagement,
        orgUnits: async () => [{ id: 'payments', name: 'Payments' }],
      }),
    );
    fireEvent.change(await screen.findByLabelText('Sort by'), {
      target: { value: 'title' },
    });
    fireEvent.change(await screen.findByLabelText('Organisation'), {
      target: { value: 'payments' },
    });
    expect(await screen.findByText('Record 5')).toBeInTheDocument();
    await act(async () => {
      late({ items: [row(1)], total: 1 });
      lateFail(new Error('stale'));
    });
    expect(screen.getByText('Record 5')).toBeInTheDocument();
    expect(screen.queryByText('Record 1')).toBeNull();
    expect(screen.queryByText(/stale/)).toBeNull();
  });
});
