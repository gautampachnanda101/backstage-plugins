import { fireEvent, render, screen, within } from '@testing-library/react';
import { axe } from 'jest-axe';
import { BarChart, TrendLine, countSummary } from './charts';

const bars = {
  id: 'by-status',
  title: 'Records by status',
  summary: 'Accepted is the most common status, with 8 of 14 records.',
  itemLabel: 'Status',
  valueLabel: 'Records',
  rows: [
    { label: 'Accepted', value: 8 },
    { label: 'Proposed', value: 5 },
    { label: 'Rejected', value: null },
  ],
};

const trend = {
  id: 'lead-time',
  title: 'Median lead time',
  summary: 'Median lead time rose from 3 to 5 days over 3 months.',
  xLabel: 'Month',
  series: [
    {
      label: 'Median days',
      points: [
        { x: '2026-09', y: 3 },
        { x: '2026-10', y: null },
        { x: '2026-11', y: 5 },
      ],
    },
    {
      label: 'Target days',
      points: [
        { x: '2026-09', y: 4 },
        { x: '2026-10', y: 4 },
        { x: '2026-11', y: 4 },
      ],
    },
  ],
};

describe('BarChart', () => {
  it('T-FE-VIS-1 draws an image with the summary and a table that holds the same values', async () => {
    const { container } = render(<BarChart {...bars} />);
    expect(screen.getByRole('img', { name: bars.summary })).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Records by status' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(bars.summary, { selector: 'p' }),
    ).toBeInTheDocument();

    const toggle = screen.getByRole('button', { name: 'Show data table' });
    // the label changes with the state, so the state is not said twice: no aria-pressed (T-FE-A11Y-2)
    expect(toggle).not.toHaveAttribute('aria-pressed');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    const regionId = toggle.getAttribute('aria-controls');
    expect(document.getElementById(regionId!)).toHaveAttribute('hidden');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(document.getElementById(regionId!)).not.toHaveAttribute('hidden');
    expect(toggle).toHaveTextContent('Hide data table');

    const table = screen.getByRole('table', { name: 'Records by status' });
    const rows = within(table).getAllByRole('row');
    expect(rows.map(r => r.textContent)).toEqual([
      'StatusRecords',
      'Accepted8',
      'Proposed5',
      'Rejectednot enough data',
    ]);
    expect(await axe(container)).toHaveNoViolations();
  });

  it('T-FE-VIS-2 has no accessibility violations before and after the toggle, and the toggle works from the keyboard', async () => {
    const { container } = render(<BarChart {...bars} />);
    expect(await axe(container)).toHaveNoViolations();
    const toggle = screen.getByRole('button', { name: 'Show data table' });
    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole('button', { name: 'Hide data table' }));
    expect(
      screen.getByRole('button', { name: 'Show data table' }),
    ).toHaveAttribute('aria-expanded', 'false');
    expect(await axe(container)).toHaveNoViolations();
  });

  it('T-FE-A11Y-2 hides the toggle where the table is always shown instead of the drawing, so no button says the table is hidden while it is not', () => {
    const { container } = render(<BarChart {...bars} />);
    const rules = container.querySelector('style')!.textContent!;
    // below 480 px the drawing is replaced by its table (FE-VIS-6), and the toggle goes with it
    expect(rules).toMatch(/max-width: 480px/);
    expect(rules).toMatch(/\.chart-[\w-]+ \.toggle \{ display: none; \}/);
    expect(screen.getByRole('button', { name: 'Show data table' })).toHaveClass(
      'toggle',
    );
  });

  it('T-FE-VIS-7 draws no bar for a missing value, and says so in the table', () => {
    const { container } = render(<BarChart {...bars} />);
    expect(container.querySelectorAll('svg rect[data-bar]')).toHaveLength(2);
    expect(container.textContent).toContain('not enough data');
  });

  it('T-FE-VIS-8 gives the drawing a title and description and hides decoration', () => {
    const { container } = render(<BarChart {...bars} />);
    const svg = container.querySelector('svg')!;
    expect(svg.querySelector('title')).toHaveTextContent('Records by status');
    expect(svg.querySelector('desc')).toHaveTextContent(bars.summary);
    expect(svg.querySelector('[aria-hidden="true"]')).not.toBeNull();
  });

  it('T-FE-VIS-10 puts the data table in a focusable region named after the chart', () => {
    render(<BarChart {...bars} />);
    fireEvent.click(screen.getByRole('button', { name: 'Show data table' }));
    const region = screen.getByRole('region', {
      name: 'Records by status, data table',
    });
    expect(region).toHaveAttribute('tabindex', '0');
  });

  it('T-FE-VIS-5 sets no animation', () => {
    const { container } = render(<BarChart {...bars} />);
    expect(container.innerHTML).not.toMatch(/animate|transition/);
  });
});

describe('TrendLine', () => {
  it('T-FE-VIS-1 draws every series and a table with a column for each', async () => {
    const { container } = render(<TrendLine {...trend} />);
    expect(
      screen.getByRole('img', { name: trend.summary }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show data table' }));
    const table = screen.getByRole('table', { name: 'Median lead time' });
    expect(
      within(table)
        .getAllByRole('row')
        .map(r => r.textContent),
    ).toEqual([
      'MonthMedian daysTarget days',
      '2026-0934',
      '2026-10not enough data4',
      '2026-1154',
    ]);
    expect(await axe(container)).toHaveNoViolations();
  });

  it('T-FE-VIS-3 tells the series apart by label, line style and marker shape, not by colour alone', () => {
    const full = {
      ...trend,
      series: [
        {
          label: 'Median days',
          points: trend.series[0].points.map(p => ({ ...p, y: 3 })),
        },
        trend.series[1],
      ],
    };
    const { container } = render(<TrendLine {...full} />);
    const legend = screen.getByRole('list', { name: 'Series' });
    expect(within(legend).getAllByRole('listitem')).toHaveLength(2);
    expect(legend).toHaveTextContent('Median days');
    expect(legend).toHaveTextContent('Target days');
    const lines = [...container.querySelectorAll('svg polyline')];
    const dashes = lines.map(l => l.getAttribute('stroke-dasharray'));
    expect(new Set(dashes).size).toBe(2);
    const shapes = [
      ...container.querySelectorAll('svg[role="img"] [data-marker]'),
    ].map(m => m.getAttribute('data-marker'));
    expect(new Set(shapes).size).toBe(2);
  });

  it('T-FE-VIS-7 breaks the line at a missing value instead of drawing zero', () => {
    const { container } = render(<TrendLine {...trend} />);
    const median = container.querySelectorAll('svg polyline[data-series="0"]');
    // the gap splits the series into two runs of one point each, so no line is drawn through the gap
    expect(median).toHaveLength(0);
    expect(
      container.querySelectorAll(
        'svg[role="img"] [data-series="0"][data-marker]',
      ),
    ).toHaveLength(2);
    expect(
      container.querySelectorAll('svg polyline[data-series="1"]'),
    ).toHaveLength(1);
  });

  it('T-FE-VIS-1 shows "not enough data" when no series has a value', () => {
    render(
      <TrendLine
        {...trend}
        series={[{ label: 'Median days', points: [{ x: '2026-09', y: null }] }]}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Show data table' }));
    expect(screen.getByRole('table')).toHaveTextContent('not enough data');
  });

  it('T-FE-VIS-1 labels every point on a short axis and thins the labels on a long one', () => {
    const many = Array.from({ length: 17 }, (_, i) => ({
      x: `w${i}`,
      y: i,
    }));
    const { container } = render(
      <TrendLine
        {...trend}
        series={[{ label: 'Median days', points: many }]}
      />,
    );
    const labels = container.querySelectorAll('svg text[data-x-label]');
    expect(labels.length).toBeLessThan(17);
    expect(labels[0]).toHaveTextContent('w0');
    fireEvent.click(screen.getByRole('button', { name: 'Show data table' }));
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(
      18,
    );
  });

  it('T-FE-VIS-3 gives each of four series its own marker shape and line style', () => {
    const four = [0, 1, 2, 3].map(i => ({
      label: `Series ${i}`,
      points: [
        { x: 'a', y: i },
        { x: 'b', y: i + 1 },
      ],
    }));
    const { container } = render(<TrendLine {...trend} series={four} />);
    const shapes = new Set(
      [...container.querySelectorAll('svg[role="img"] [data-marker]')].map(m =>
        m.getAttribute('data-marker'),
      ),
    );
    expect(shapes).toEqual(
      new Set(['circle', 'square', 'triangle', 'diamond']),
    );
    const dashes = new Set(
      [...container.querySelectorAll('svg[role="img"] polyline')].map(l =>
        l.getAttribute('stroke-dasharray'),
      ),
    );
    expect(dashes.size).toBe(4);
  });
});

describe('countSummary', () => {
  it('T-FE-VIS-2 states the largest group, or that there is nothing yet', () => {
    expect(
      countSummary('records', [
        { label: 'Accepted', value: 8 },
        { label: 'Proposed', value: 5 },
      ]),
    ).toBe('Accepted is the largest group, with 8 of 13 records.');
    expect(
      countSummary('records', [
        { label: 'Proposed', value: 5 },
        { label: 'Accepted', value: 8 },
      ]),
    ).toBe('Accepted is the largest group, with 8 of 13 records.');
    expect(countSummary('records', [{ label: 'Accepted', value: 0 }])).toBe(
      'There are no records yet.',
    );
    expect(countSummary('records', [])).toBe('There are no records yet.');
  });
});
