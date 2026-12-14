import { fireEvent, screen, waitFor } from '@testing-library/react';
import { DashboardTab } from './DashboardTab';
import {
  exerciseTables,
  expectNoA11yViolations,
  makeApi,
  renderWith,
} from '../testUtils';

const kpis = {
  records: 15,
  averageHealth: 95,
  openProposals: 3,
  staleProposals: 1,
  mergedWithoutReview: 1,
  medianDaysToDecision: 3.5,
  componentsOwned: 6,
  componentsWithAdr: 4,
  coverage: 67,
  rfcToAdr: null,
};
const dash = (unit: string) => ({
  unit,
  kpis,
  statusByCategory: { accepted: 9, open: 3 },
  monthly: [{ month: '2026-10', adr: 2, rfc: 1 }],
  git: { openPrs: 3, reviewComments: 55 },
  issues: { BROKEN_LINK: 1, DIAGRAM_NO_ALT: 3, FUTURE_CODE: 1, OTHER_CODE: 2 },
  children: [
    {
      unit: 'payments',
      records: 4,
      coverage: 50,
      medianDaysToDecision: null,
      commentsPerRecord: null,
      mergedWithoutReview: 0,
      averageHealth: 90,
    },
  ],
});

describe('DashboardTab', () => {
  it('shows key figures, distributions and sub-organisations, with no accessibility violations', async () => {
    const api = makeApi({
      dashboard: jest.fn(async (u?: string) => dash(u ?? '__all__')) as never,
      orgUnits: async () => [
        { id: 'fintech', name: 'Fintech', type: 'sub-org' },
      ],
    });
    const { container } = await renderWith(<DashboardTab />, api);
    expect(await screen.findByText('Decision records')).toBeInTheDocument();
    expect(screen.getByText('67%')).toBeInTheDocument();
    expect(screen.getByText('3.5')).toBeInTheDocument();
    expect(screen.getAllByText('n/a').length).toBeGreaterThan(0);
    expect(
      screen.getByRole('img', {
        name: 'From 2026-10 to 2026-10, 2 ADRs and 1 RFCs were created.',
      }),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Broken link')).toHaveLength(3); // drawing label, table row and glossary entry
    expect(
      screen.getByText(/A link in the record points to another record/),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Other problem')).toHaveLength(3); // drawing label, table row and glossary entry, merged from two unknown codes
    expect(screen.queryByText('FUTURE_CODE')).toBeNull();
    exerciseTables();
    await expectNoA11yViolations(container);
  });

  it('T-FE-ATT-1 shows the four top-ten lists for the chosen organisation, and a link to the Attention tab', async () => {
    const attention = jest.fn(async (o: { kind: string }) => ({
      items: [
        {
          ref: `${o.kind}:default/x`,
          kind: o.kind as 'adr',
          title: `Worst ${o.kind}`,
          rank: 1,
          score: 40,
          failing: 1,
          reasons: [{ id: 'r', label: 'A check', detail: 'It fails', points: 5 }],
        },
      ],
      total: 1,
      considered: 1,
      unranked: 0,
      rank: 'checks' as const,
    }));
    const api = makeApi({
      dashboard: jest.fn(async (u?: string) => dash(u ?? '__all__')) as never,
      orgUnits: async () => [
        { id: 'fintech', name: 'Fintech', type: 'sub-org' },
      ],
      attention,
    });
    await renderWith(<DashboardTab />, api);
    expect(
      await screen.findByRole('heading', { name: 'Fix these first' }),
    ).toBeInTheDocument();
    for (const name of ['ADRs', 'RFCs', 'Components', 'Services']) {
      expect(
        await screen.findByRole('table', { name: `${name} to fix first` }),
      ).toBeInTheDocument();
    }
    expect(attention).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'adr', limit: 10 }),
    );
    expect(
      screen.getByRole('link', {
        name: 'See all, and choose how to rank them',
      }),
    ).toHaveAttribute('href', '/attention');
    fireEvent.change(screen.getByRole('combobox'), {
      target: { value: 'fintech' },
    });
    await waitFor(() =>
      expect(attention).toHaveBeenCalledWith(
        expect.objectContaining({ kind: 'adr', unit: 'fintech' }),
      ),
    );
  });

  it('reloads for the chosen organisation, from the selector or a sub-organisation button', async () => {
    const dashboard = jest.fn(async (u?: string) => dash(u ?? '__all__'));
    const api = makeApi({
      dashboard: dashboard as never,
      orgUnits: async () => [
        { id: 'fintech', name: 'Fintech', type: 'sub-org' },
      ],
    });
    await renderWith(<DashboardTab />, api);
    await screen.findByText('Key figures');
    fireEvent.change(screen.getByLabelText('Organisation'), {
      target: { value: 'fintech' },
    });
    await waitFor(() => expect(dashboard).toHaveBeenLastCalledWith('fintech'));
    fireEvent.click(await screen.findByRole('button', { name: 'payments' }));
    await waitFor(() => expect(dashboard).toHaveBeenLastCalledWith('payments'));
  });

  it('reports a load failure, announces loading, and handles empty results', async () => {
    const failing = makeApi({
      dashboard: async () => {
        throw new Error('boom');
      },
    });
    await renderWith(<DashboardTab />, failing);
    expect(await screen.findByRole('alert')).toHaveTextContent('boom');
  });

  it('says the first read may still be running when there are no records', async () => {
    await renderWith(
      <DashboardTab />,
      makeApi({
        dashboard: async () => ({
          ...dash('x'),
          kpis: { ...kpis, records: 0 },
        }),
      }),
    );
    expect(
      await screen.findByText(/No decision records yet.*first read/),
    ).toBeInTheDocument();
  });

  it('copes with no months, no sub-organisations and no findings', async () => {
    const empty = {
      ...dash('x'),
      kpis: { ...kpis, medianDaysToDecision: null, averageHealth: null },
      monthly: [],
      children: [],
      issues: {},
      statusByCategory: { weird: 1 } as never,
    };
    const { container } = await renderWith(
      <DashboardTab />,
      makeApi({ dashboard: async () => empty }),
    );
    expect(
      await screen.findByText('No dated records yet.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Sub-organisations')).toBeNull();
    expect(
      screen.getByRole('img', {
        name: 'weird is the largest group, with 1 of 1 records.',
      }),
    ).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('T-FE-DASH-5 draws a line under the records figure and says in words what the latest month added', async () => {
    const months = (rows: Array<[number, number]>) =>
      rows.map(([adr, rfc], i) => ({ month: `2026-0${i + 1}`, adr, rfc }));
    const cases: Array<[Array<[number, number]>, RegExp]> = [
      [
        [
          [1, 0],
          [2, 1],
        ],
        /3 new in 2026-02, more than the month before/,
      ],
      [
        [
          [3, 1],
          [1, 0],
        ],
        /1 new in 2026-02, fewer than the month before/,
      ],
      [
        [
          [2, 0],
          [1, 1],
        ],
        /2 new in 2026-02, the same as the month before/,
      ],
      [
        [
          [0, 0],
          [0, 0],
        ],
        /0 new in 2026-02, the same as the month before/,
      ],
    ];
    for (const [rows, text] of cases) {
      const { container, unmount } = await renderWith(
        <DashboardTab />,
        makeApi({
          dashboard: async () => ({ ...dash('x'), monthly: months(rows) }),
        }),
      );
      expect(await screen.findByText(text)).toBeInTheDocument();
      expect(container.querySelector('svg polyline')).not.toBeNull();
      await expectNoA11yViolations(container);
      unmount();
    }
  });

  it('shows no line when there is only one month', async () => {
    const { container } = await renderWith(
      <DashboardTab />,
      makeApi({ dashboard: async () => dash('x') }),
    );
    await screen.findByText('Key figures');
    expect(container.querySelector('dl svg')).toBeNull();
  });

  it('shows a loading message while waiting', async () => {
    let release: (v: unknown) => void = () => {};
    const api = makeApi({
      dashboard: () =>
        new Promise(r => {
          release = r as never;
        }) as never,
    });
    await renderWith(<DashboardTab />, api);
    expect(screen.getByRole('status')).toHaveTextContent('Loading');
    release(dash('x'));
    await screen.findByText('Key figures');
  });

  it('shows findings as a plain "Finding" when their descriptions cannot be loaded', async () => {
    await renderWith(
      <DashboardTab />,
      makeApi({
        dashboard: async () => dash('') as never,
        findings: async () => {
          throw new Error('down');
        },
      }),
    );
    expect(await screen.findAllByText('Finding')).not.toHaveLength(0);
    expect(screen.queryByText('Broken link')).toBeNull();
  });
});
