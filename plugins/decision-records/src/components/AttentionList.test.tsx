import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { AttentionPage, AttentionRow } from '../api/types';
import { AttentionList } from './AttentionList';
import {
  exerciseTables,
  expectNoA11yViolations,
  makeApi,
  renderWith,
} from '../testUtils';

const row = (over: Partial<AttentionRow> = {}): AttentionRow => ({
  ref: 'adr:default/a1',
  kind: 'adr',
  title: 'Use Postgres',
  rank: 1,
  score: 60,
  failing: 2,
  reasons: [
    {
      id: 'review-overdue',
      label: 'Review date has not passed',
      detail: 'Review was due 2026-01-01',
      points: 10,
    },
    {
      id: 'completeness',
      label: 'Required sections are filled in',
      detail: '20% complete',
      points: 20,
    },
  ],
  ...over,
});
const page = (over: Partial<AttentionPage> = {}): AttentionPage => ({
  items: [row()],
  total: 1,
  considered: 1,
  unranked: 0,
  rank: 'checks',
  ...over,
});

describe('AttentionList', () => {
  it('T-FE-ATT-1 names the list, links each item and gives its score and the sentence of each failing check', async () => {
    const attention = jest.fn(async () => page());
    const { container } = await renderWith(
      <AttentionList kind="adr" limit={10} />,
      makeApi({ attention }),
    );
    expect(
      await screen.findByRole('heading', { name: 'ADRs' }),
    ).toBeInTheDocument();
    const table = await screen.findByRole('table', {
      name: 'ADRs to fix first',
    });
    expect(
      within(table).getByRole('link', { name: 'Use Postgres' }),
    ).toHaveAttribute('href', '/catalog/default/adr/a1');
    expect(within(table).getByText(/Review was due 2026-01-01/)).toBeVisible();
    expect(within(table).getByText(/20% complete/)).toBeVisible();
    expect(within(table).getByText('60')).toBeVisible();
    expect(attention).toHaveBeenCalledWith({
      kind: 'adr',
      rank: undefined,
      unit: undefined,
      limit: 10,
      cursor: undefined,
    });
    exerciseTables();
    await expectNoA11yViolations(container);
  });

  it('T-FE-ATT-2 passes the rank and the unit to the backend', async () => {
    const attention = jest.fn(async () => page());
    await renderWith(
      <AttentionList kind="service" rank="rules" unit="fin" />,
      makeApi({ attention }),
    );
    await screen.findByRole('heading', { name: 'Services' });
    expect(attention).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'service', rank: 'rules', unit: 'fin' }),
    );
  });

  it('T-FE-ATT-2 reports the rank in force once it has loaded', async () => {
    const seen = jest.fn();
    await renderWith(
      <AttentionList kind="rfc" onLoaded={seen} />,
      makeApi({ attention: async () => page({ rank: 'score' }) }),
    );
    await waitFor(() =>
      expect(seen).toHaveBeenCalledWith(
        expect.objectContaining({ rank: 'score' }),
      ),
    );
  });

  it('T-FE-ATT-4a says when nothing needs attention, after looking at some items', async () => {
    await renderWith(
      <AttentionList kind="component" />,
      makeApi({
        attention: async () => page({ items: [], total: 0, considered: 5 }),
      }),
    );
    expect(await screen.findByText(/Nothing needs attention/)).toBeVisible();
    expect(screen.queryByText(/found yet/)).toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('T-FE-ATT-4a does not say that nothing needs attention when there was nothing to look at yet', async () => {
    const { container } = await renderWith(
      <AttentionList kind="adr" />,
      makeApi({
        attention: async () => page({ items: [], total: 0, considered: 0 }),
      }),
    );
    expect(
      await screen.findByText(
        /No ADRs found yet\. If this was only just started, the first scan can take a few minutes\./,
      ),
    ).toBeVisible();
    expect(screen.queryByText(/Nothing needs attention/)).toBeNull();
    await expectNoA11yViolations(container);
  });

  it('T-FE-ATT-5 says how many have no repository facts, and that this is not a failure', async () => {
    await renderWith(
      <AttentionList kind="service" />,
      makeApi({
        attention: async () =>
          page({
            items: [row({ ref: 'component:default/api', kind: 'service' })],
            unranked: 3,
          }),
      }),
    );
    expect(
      await screen.findByText(
        /3 are not ranked because they have no repository data\. That is not a failure\./,
      ),
    ).toBeVisible();
  });

  it('T-FE-ATT-5 does not mention unranked items when there are none', async () => {
    await renderWith(
      <AttentionList kind="adr" />,
      makeApi({ attention: async () => page() }),
    );
    await screen.findByRole('table');
    expect(screen.queryByText(/not ranked/)).toBeNull();
  });

  it('T-FE-ATT-2 loads more rows only when asked to offer it', async () => {
    const attention = jest
      .fn()
      .mockResolvedValueOnce(page({ total: 2, nextCursor: 'c1' } as never))
      .mockResolvedValueOnce(
        page({
          items: [row({ ref: 'adr:default/a2', title: 'Use Kafka', rank: 2 })],
          total: 2,
        }),
      );
    await renderWith(
      <AttentionList kind="adr" limit={1} more />,
      makeApi({ attention }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));
    expect(
      await screen.findByRole('link', { name: 'Use Kafka' }),
    ).toBeInTheDocument();
    expect(attention).toHaveBeenLastCalledWith(
      expect.objectContaining({ cursor: 'c1' }),
    );
  });

  it('T-FE-ATT-1 offers no Show more on the compact list, even when there is more', async () => {
    await renderWith(
      <AttentionList kind="adr" />,
      makeApi({
        attention: async () => page({ nextCursor: 'c1' } as never),
      }),
    );
    await screen.findByRole('table');
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });

  it('T-FE-ATT-4 says in words when the list could not be loaded', async () => {
    await renderWith(
      <AttentionList kind="adr" />,
      makeApi({
        attention: async () => {
          throw new Error('boom');
        },
      }),
    );
    expect(await screen.findByText(/Could not load ADRs: boom/)).toBeVisible();
  });
});
