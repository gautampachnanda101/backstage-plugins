import { fireEvent, screen, waitFor } from '@testing-library/react';
import { HealthTab } from './HealthTab';
import { expectNoA11yViolations, makeApi, renderWith } from '../testUtils';

const item = (n: number, passed = false) => ({
  ref: `adr:default/a${n}`,
  kind: 'ADR',
  title: `Record ${n}`,
  unit: 'payments',
  health: {
    score: 70 + n,
    checks: [
      {
        id: 'x',
        label: 'Links resolve',
        passed,
        deduction: passed ? 0 : 5,
        detail: '',
      },
    ],
  },
});

describe('HealthTab', () => {
  it('lists records worst-first, links to their pages and loads more on request', async () => {
    const healthPage = jest.fn(async ({ cursor }: { cursor?: string }) =>
      cursor
        ? { unit: '__all__', total: 3, items: [item(3, true)] }
        : {
            unit: '__all__',
            total: 3,
            items: [item(1), item(2)],
            nextCursor: '2',
          },
    );
    const { container } = await renderWith(
      <HealthTab />,
      makeApi({ healthPage: healthPage as never }),
    );
    expect(
      await screen.findByRole('link', { name: 'Record 1' }),
    ).toHaveAttribute('href', '/catalog/default/adr/a1');
    expect(screen.getAllByText('Links resolve')).toHaveLength(2);
    await expectNoA11yViolations(container);
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(
      await screen.findByRole('link', { name: 'Record 3' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Nothing')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
    expect(healthPage).toHaveBeenLastCalledWith({
      unit: undefined,
      cursor: '2',
      limit: 25,
    });
  });

  it('starts over when the organisation changes', async () => {
    const healthPage = jest.fn(async () => ({
      unit: 'x',
      total: 1,
      items: [item(1)],
    }));
    await renderWith(
      <HealthTab />,
      makeApi({
        healthPage: healthPage as never,
        orgUnits: async () => [
          { id: 'payments', name: 'Payments', type: 'team' },
        ],
      }),
    );
    await screen.findByText('Record 1');
    fireEvent.change(screen.getByLabelText('Organisation'), {
      target: { value: 'payments' },
    });
    await waitFor(() =>
      expect(healthPage).toHaveBeenLastCalledWith({
        unit: 'payments',
        cursor: undefined,
        limit: 25,
      }),
    );
  });

  it('says so when nothing matches and when loading fails', async () => {
    const empty = await renderWith(
      <HealthTab />,
      makeApi({ healthPage: async () => ({ unit: 'x', total: 0, items: [] }) }),
    );
    expect(await screen.findByText('No records match.')).toBeInTheDocument();
    empty.unmount();
    await renderWith(
      <HealthTab />,
      makeApi({
        healthPage: async () => {
          throw new Error('down');
        },
      }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('down');
  });

  it('ignores a response that arrives after the tab was left', async () => {
    let release: (v: unknown) => void = () => {};
    const view = await renderWith(
      <HealthTab />,
      makeApi({
        healthPage: () =>
          new Promise(r => {
            release = r as never;
          }) as never,
      }),
    );
    view.unmount();
    release({ unit: 'x', total: 1, items: [item(1)] });
    await Promise.resolve();
    expect(screen.queryByText('Record 1')).toBeNull();
  });

  it('ignores a failure that arrives after the tab was left', async () => {
    let fail: (e: Error) => void = () => {};
    const view = await renderWith(
      <HealthTab />,
      makeApi({
        healthPage: () =>
          new Promise((_, r) => {
            fail = r;
          }) as never,
      }),
    );
    view.unmount();
    fail(new Error('late'));
    await Promise.resolve();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('explains how the score is built, and says so when the rules cannot be loaded', async () => {
    const healthPage = jest.fn(async () => ({
      unit: '__all__',
      total: 0,
      items: [],
    }));
    const { container } = await renderWith(
      <HealthTab />,
      makeApi({
        healthPage: healthPage as never,
        scoring: async () => ({
          total: 100,
          items: [
            {
              id: 'missing-owner',
              label: 'Has an owner',
              description: 'The record names no owner.',
              maxPoints: 40,
            },
          ],
        }),
      }),
    );
    expect(
      await screen.findByRole('heading', { name: 'How health is scored' }),
    ).toBeInTheDocument();
    expect(screen.getByText('The record names no owner.')).toBeInTheDocument();
    expect(screen.getByText('40')).toBeInTheDocument();
    await expectNoA11yViolations(container);

    await renderWith(
      <HealthTab />,
      makeApi({
        healthPage: healthPage as never,
        scoring: () => Promise.reject(new Error('down')),
      }),
    );
    expect(
      await screen.findByText('The scoring rules are not available: down'),
    ).toBeInTheDocument();
  });
});
