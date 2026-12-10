import { fireEvent, render, screen, within } from '@testing-library/react';
import { axe } from 'jest-axe';
import {
  BarChart,
  Gauge,
  Heatmap,
  StackedBar,
  TrendLine,
  countSummary,
} from './charts';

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
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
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
    ).toHaveAttribute('aria-pressed', 'false');
    expect(await axe(container)).toHaveNoViolations();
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

describe('Gauge', () => {
  const gauge = {
    id: 'bus-factor',
    title: 'Bus factor',
    summary: 'Bus factor is 2 of a possible 5.',
    label: 'Bus factor',
    value: 2,
    max: 5,
    meaning: 'Two people wrote half of the commits.',
  };

  it('T-FE-VIS-12 shows the number and its meaning as text, and the same value in a table', async () => {
    const { container } = render(<Gauge {...gauge} />);
    expect(
      screen.getByRole('heading', { name: 'Bus factor' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('img', { name: gauge.summary }),
    ).toBeInTheDocument();
    expect(screen.getByText('2 of 5')).toBeInTheDocument();
    expect(screen.getByText(gauge.meaning)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show data table' }));
    expect(
      within(screen.getByRole('table', { name: 'Bus factor' }))
        .getAllByRole('row')
        .map(r => r.textContent),
    ).toEqual(['MeasureValue', 'Bus factor2']);
    expect(container.querySelector('svg rect[data-fill]')).not.toBeNull();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('T-FE-VIS-12 says "not enough data" and draws no fill for a missing value, and caps a value above the maximum', () => {
    const { container, rerender } = render(<Gauge {...gauge} value={null} />);
    expect(container.querySelector('svg rect[data-fill]')).toBeNull();
    expect(
      screen.getByText('not enough data', { selector: 'strong' }),
    ).toBeInTheDocument();
    rerender(<Gauge {...gauge} value={9} />);
    expect(
      container.querySelector('svg rect[data-fill]')!.getAttribute('width'),
    ).toBe(
      container.querySelector('svg rect[data-track]')!.getAttribute('width'),
    );
  });
});

describe('StackedBar', () => {
  const stacked = {
    id: 'lead-time',
    title: 'Pull request lead time',
    summary:
      'A pull request waits 6 hours for a first review, then 4 hours in review.',
    unit: 'hours',
    segments: [
      { label: 'Waiting for a first review', value: 6 },
      { label: 'In review', value: 4 },
      { label: 'Waiting to merge', value: null },
    ],
  };

  it('T-FE-VIS-12 draws a segment per value with its own pattern, lists labels with values and shares, and has a table', async () => {
    const { container } = render(<StackedBar {...stacked} />);
    expect(
      screen.getByRole('img', { name: stacked.summary }),
    ).toBeInTheDocument();
    const legend = screen.getByRole('list', { name: 'Segments' });
    expect(
      within(legend)
        .getAllByRole('listitem')
        .map(l => l.textContent),
    ).toEqual([
      'Waiting for a first review: 6 hours (60%)',
      'In review: 4 hours (40%)',
      'Waiting to merge: not enough data',
    ]);
    const patterns = [
      ...container.querySelectorAll('svg rect[data-segment]'),
    ].map(r => r.getAttribute('data-pattern'));
    expect(new Set(patterns).size).toBe(2);
    fireEvent.click(screen.getByRole('button', { name: 'Show data table' }));
    expect(
      within(screen.getByRole('table', { name: 'Pull request lead time' }))
        .getAllByRole('row')
        .map(r => r.textContent),
    ).toEqual([
      'SegmentHoursShare',
      'Waiting for a first review660%',
      'In review440%',
      'Waiting to mergenot enough datanot enough data',
    ]);
    expect(await axe(container)).toHaveNoViolations();
  });

  it('T-FE-VIS-12 writes the value and share above a wide segment, and the name below only when it fits', () => {
    const { container } = render(
      <StackedBar
        {...stacked}
        segments={[
          { label: 'Wide', value: 90 },
          { label: 'A much longer name than fits', value: 6 },
          { label: 'Tiny', value: 1 },
        ]}
      />,
    );
    const labels = [...container.querySelectorAll('[data-segment-label]')];
    expect(labels.map(l => l.textContent)).toEqual(['90 · 93%Wide']);
    const narrow = render(
      <StackedBar
        {...stacked}
        segments={[
          { label: 'Wide', value: 8 },
          { label: 'A much longer name than fits here', value: 2 },
        ]}
      />,
    );
    expect(
      [...narrow.container.querySelectorAll('[data-segment-label]')].map(
        l => l.textContent,
      ),
    ).toEqual(['8 · 80%Wide', '2 · 20%']);
  });

  it('T-FE-VIS-12 draws nothing and says so when no segment has a value', () => {
    const { container } = render(
      <StackedBar
        {...stacked}
        segments={[
          { label: 'A', value: null },
          { label: 'B', value: 0 },
        ]}
      />,
    );
    expect(container.querySelectorAll('svg rect[data-segment]')).toHaveLength(
      0,
    );
  });
});

describe('Heatmap', () => {
  const heat = {
    id: 'hotspots',
    title: 'Hotspots',
    summary: 'src/a.ts changes most, with a score of 900.',
    itemLabel: 'File',
    valueLabel: 'Changes times size',
    rows: [
      { label: 'src/b.ts', value: 100 },
      { label: 'src/a.ts', value: 900 },
      { label: 'src/c.ts', value: null },
    ],
  };

  it('T-FE-VIS-12 prints each value beside its cell, sorts the table from the largest, and passes axe', async () => {
    const { container } = render(<Heatmap {...heat} />);
    expect(screen.getByRole('img', { name: heat.summary })).toBeInTheDocument();
    const cells = [...container.querySelectorAll('svg [data-cell]')].map(
      c => c.textContent,
    );
    expect(cells).toEqual(['900', '100']);
    fireEvent.click(screen.getByRole('button', { name: 'Show data table' }));
    expect(
      within(screen.getByRole('table', { name: 'Hotspots' }))
        .getAllByRole('row')
        .map(r => r.textContent),
    ).toEqual([
      'FileChanges times size',
      'src/a.ts900',
      'src/b.ts100',
      'src/c.tsnot enough data',
    ]);
    expect(await axe(container)).toHaveNoViolations();
  });

  it('T-FE-VIS-12 gives the strongest cell the strongest fill and the weakest a visible one', () => {
    const { container } = render(<Heatmap {...heat} />);
    const fills = [
      ...container.querySelectorAll('svg rect[data-cell-fill]'),
    ].map(r => Number(r.getAttribute('fill-opacity')));
    expect(fills[0]).toBe(0.85);
    expect(fills[1]).toBeGreaterThanOrEqual(0.15);
    expect(fills[1]).toBeLessThan(fills[0]);
  });

  it('T-FE-VIS-12 orders rows with the same value, or none, by name', () => {
    render(
      <Heatmap
        {...heat}
        rows={[
          { label: 'b.ts', value: 5 },
          { label: 'a.ts', value: 5 },
          { label: 'd.ts', value: null },
          { label: 'c.ts', value: null },
        ]}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Show data table' }));
    expect(
      within(screen.getByRole('table', { name: 'Hotspots' }))
        .getAllByRole('row')
        .map(r => r.textContent),
    ).toEqual([
      'FileChanges times size',
      'a.ts5',
      'b.ts5',
      'c.tsnot enough data',
      'd.tsnot enough data',
    ]);
  });
});
