import { act, fireEvent, screen, within } from '@testing-library/react';
import { QualityTab } from './QualityTab';
import { expectNoA11yViolations, makeApi, renderWith } from '../testUtils';

const action = {
  code: 'LOW_COMPLETENESS',
  label: 'Complete the record',
  detail: 'Add the missing sections: Consequences',
  link: 'https://github.com/a/b/edit/main/x.md',
};

const compliance0 = {
  total: 4,
  items: [
    {
      ref: 'adr:default/a1',
      title: 'Use Postgres',
      template: 'madr-4-full',
      completeness: 60,
      missingSections: ['Consequences'],
      findings: [],
      actions: [action],
    },
  ],
  summary: {
    total: 4,
    compliant: 3,
    compliance: 75,
    byTemplate: [
      { template: 'madr-4-full', total: 4, compliant: 3, compliance: 75 },
    ],
  },
};

const sla = {
  total: 2,
  items: [
    {
      record: 'adr:default/a1',
      number: 7,
      url: 'https://github.com/a/b/pull/7',
      title: 'Add the ADR',
      openedAt: '2026-06-01T09:00:00Z',
      elapsedHours: 100,
      limitHours: 48,
      status: 'breached' as const,
      action: { ...action, code: 'SLA_BREACHED', label: 'Review this now' },
    },
    {
      record: 'adr:default/a2',
      number: 8,
      url: 'https://github.com/a/b/pull/8',
      title: 'Another',
      openedAt: '2026-06-02T09:00:00Z',
      elapsedHours: 2,
      limitHours: 48,
      status: 'ok' as const,
    },
  ],
  summary: {
    counts: { ok: 1, 'at-risk': 0, breached: 1 },
    compliance: 50,
  },
};

const linksData = {
  total: 1,
  items: [
    {
      ref: 'adr:default/a1',
      kind: 'ADR',
      title: 'Use Postgres',
      inbound: { supersedes: 0, implements: 1, relatesTo: 0, decisionFor: 0 },
      outbound: { supersedes: 1, implements: 0, relatesTo: 0, decisionFor: 2 },
      supersedeChain: 2,
      brokenLinks: 1,
      flags: ['broken' as const],
      actions: [{ ...action, code: 'BROKEN_LINK', label: 'Fix the link' }],
    },
  ],
};

const impact = {
  total: 1,
  items: [
    {
      ref: 'adr:default/a1',
      kind: 'ADR',
      title: 'Use Postgres',
      score: 72,
      percentile: 80,
      band: 'typical' as const,
      factors: [
        {
          id: 'reach',
          label: 'Reach',
          value: 3,
          points: 15,
          maxPoints: 25,
          detail: '3 records refer to it',
        },
      ],
    },
  ],
};

const apiWith = (over = {}) =>
  makeApi({
    compliance: async () => compliance0,
    sla: async () => sla,
    links: async () => linksData,
    impact: async () => impact,
    ...over,
  });

describe('QualityTab', () => {
  it('T-MET-TXT-6 shows the paragraphs the backend sends, and none when it sends none', async () => {
    const first = await renderWith(
      <QualityTab />,
      apiWith({
        about: async () => ({
          dataSource: 'scm' as const,
          showLogins: false,
          pageNotes: { impact: 'Our own words about impact.' },
        }),
      }),
    );
    expect(
      await screen.findByText('Our own words about impact.'),
    ).toBeInTheDocument();
    first.unmount();
    await renderWith(
      <QualityTab />,
      apiWith({
        about: async () => ({ dataSource: 'scm' as const, showLogins: false }),
      }),
    );
    await screen.findByRole('heading', { name: 'Impact' });
    expect(screen.queryByText(/indicator to read together/)).toBeNull();
  });

  it('T-MET-CMP-4 shows the compliance summary and the list with its actions, and passes axe', async () => {
    const { container } = await renderWith(<QualityTab />, apiWith());
    expect(
      await screen.findByText(/3 of 4 records follow their template \(75%\)/),
    ).toBeInTheDocument();
    const table = await screen.findByRole('table', {
      name: 'Records that do not follow their template',
    });
    expect(
      within(table).getByRole('link', { name: 'Use Postgres' }),
    ).toHaveAttribute('href', '/catalog/default/adr/a1');
    expect(table).toHaveTextContent(/^.*60%/);
    expect(table).not.toHaveTextContent('6000%');
    expect(table).toHaveTextContent('Consequences');
    expect(
      within(table).getByRole('link', { name: 'Complete the record' }),
    ).toHaveAttribute('href', action.link);
    expect(
      screen.getByRole('table', { name: 'Compliance by template' }),
    ).toHaveTextContent('madr-4-full');
    await expectNoA11yViolations(container);
  });

  it('T-FE-TBL-4 every Quality table can be sorted by each of its columns and searched', async () => {
    await renderWith(<QualityTab />, apiWith());
    await screen.findByText(/3 of 4 records follow/);
    for (const table of await screen.findAllByRole('region', {
      name: /, table$/,
    })) {
      for (const b of within(table).getAllByRole('button')) {
        fireEvent.click(b);
      }
    }
    expect(screen.getAllByRole('searchbox').length).toBeGreaterThanOrEqual(5);
    fireEvent.change(
      screen.getByRole('searchbox', {
        name: 'Search Records ranked by impact',
      }),
      { target: { value: 'postgres' } },
    );
    expect(screen.getAllByRole('status').length).toBeGreaterThan(0);
  });

  it('T-MET-SLA-5 shows review waits against their limits, with the text form of the status and its action', async () => {
    await renderWith(<QualityTab />, apiWith());
    expect(
      await screen.findByText(/50% of reviews were on time/),
    ).toBeInTheDocument();
    const table = await screen.findByRole('table', {
      name: 'Open decision pull requests and how long they have waited',
    });
    expect(table).toHaveTextContent('Breached');
    expect(table).toHaveTextContent('4.2 days of 2 days');
    expect(table).toHaveTextContent('On time');
    expect(
      within(table).getByRole('link', { name: 'Review this now' }),
    ).toBeInTheDocument();
  });

  it('T-MET-LNK-5 lists the links of each record with flags and actions', async () => {
    await renderWith(<QualityTab />, apiWith());
    const table = await screen.findByRole('table', {
      name: 'Links between records',
    });
    expect(table).toHaveTextContent('Broken link');
    expect(table).toHaveTextContent('Fix the link');
    expect(table).toHaveTextContent('2');
  });

  it('T-MET-IMP-5 ranks records by impact with every factor, and says the score is an indicator', async () => {
    await renderWith(<QualityTab />, apiWith());
    expect(
      await screen.findByText(/an indicator to read together with the record/),
    ).toBeInTheDocument();
    const table = await screen.findByRole('table', {
      name: 'Records ranked by impact',
    });
    expect(table).toHaveTextContent('72');
    expect(table).toHaveTextContent('Reach: 15 of 25 points');
    expect(table).toHaveTextContent('3 records refer to it');
    expect(table).toHaveTextContent('Typical');
  });

  it('T-MET-IMP-5 says "not enough data" for a band that cannot be compared', async () => {
    await renderWith(
      <QualityTab />,
      apiWith({
        impact: async () => ({
          total: 1,
          items: [{ ...impact.items[0], band: 'not-enough-data' as const }],
        }),
      }),
    );
    expect(await screen.findByText('Not enough data')).toBeInTheDocument();
  });

  it('shows "Show more" on each list that has another page, and the empty and error states', async () => {
    const more = jest.fn(async ({ cursor }: { cursor?: string }) =>
      cursor
        ? {
            ...compliance0,
            items: [
              {
                ...compliance0.items[0],
                ref: 'adr:default/a9',
                title: 'Second',
              },
            ],
          }
        : { ...compliance0, nextCursor: 'c2' },
    );
    await renderWith(
      <QualityTab />,
      apiWith({
        compliance: more,
        sla: async () => ({
          ...sla,
          items: [],
          total: 0,
          summary: {
            counts: { ok: 0, 'at-risk': 0, breached: 0 },
            compliance: null,
          },
        }),
        links: async () => ({ items: [], total: 0 }),
        impact: async () => Promise.reject(new Error('down')),
      }),
    );
    await screen.findByRole('table', {
      name: 'Records that do not follow their template',
    });
    fireEvent.click(screen.getAllByRole('button', { name: 'Show more' })[0]);
    expect(await screen.findByText('Second')).toBeInTheDocument();
    expect(
      await screen.findByText('No open decision pull request.'),
    ).toBeInTheDocument();
    expect(
      await screen.findByText('There are no records yet.'),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(/Could not load impact: down/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/No review has been decided yet/),
    ).toBeInTheDocument();
  });

  it('shows "no records" for compliance and a failure of the others', async () => {
    await renderWith(
      <QualityTab />,
      apiWith({
        compliance: async () => ({
          ...compliance0,
          items: [],
          total: 0,
          summary: { total: 0, compliant: 0, compliance: null, byTemplate: [] },
        }),
        sla: async () => Promise.reject(new Error('sla down')),
        links: async () => Promise.reject(new Error('links down')),
      }),
    );
    expect(
      await screen.findByText('Every record follows its template.'),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(/Could not load review waits: sla down/),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(/Could not load links: links down/),
    ).toBeInTheDocument();
  });
  it('shows "Nothing" and "None" for a record with no missing section and no problem, and ignores a late answer for an organisation that is no longer selected', async () => {
    let late!: (v: unknown) => void;
    let lateFail!: (e: Error) => void;
    const compliance = jest
      .fn()
      .mockImplementationOnce(() => new Promise(r => (late = r)))
      .mockImplementation(async () => ({
        ...compliance0,
        items: [
          { ...compliance0.items[0], title: 'Fresh', missingSections: [] },
        ],
      }));
    const links = jest
      .fn()
      .mockImplementationOnce(() => new Promise((_r, rej) => (lateFail = rej)))
      .mockImplementation(async () => ({
        total: 1,
        items: [{ ...linksData.items[0], flags: [], actions: [] }],
      }));
    await renderWith(
      <QualityTab />,
      apiWith({
        compliance,
        links,
        orgUnits: async () => [{ id: 'payments', name: 'Payments' }],
      }),
    );
    fireEvent.change(await screen.findByLabelText('Organisation'), {
      target: { value: 'payments' },
    });
    expect(await screen.findByText('Fresh')).toBeInTheDocument();
    await act(async () => {
      late(compliance0);
      lateFail(new Error('stale'));
    });
    expect(screen.getByText('Fresh')).toBeInTheDocument();
    expect(screen.queryByText(/stale/)).toBeNull();
    expect(screen.getAllByText('Nothing').length).toBeGreaterThan(0);
    expect(screen.getAllByText('None').length).toBeGreaterThan(0);
  });
});
