import { ReactNode, useState } from 'react';

/**
 * Charts as plain SVG, each with an equivalent table (FE-CHART-1, FE-CHART-2, FE-VIS-1..8, CNV-A11Y-7, CNV-A11Y-9).
 * One data model feeds both the drawing and the table, so they cannot differ. Chrome (text, axes, outlines) takes the text colour,
 * so it holds in light, dark and forced-colors themes; series colours come from PALETTE, and series also differ by line style and marker shape.
 */

const MISSING = 'not enough data';
const ink = 'currentColor';
const soft = 'color-mix(in srgb, currentColor 18%, transparent)';
const muted = 'color-mix(in srgb, currentColor 80%, transparent)';
/**
 * Series colours: blue, orange, green, purple, pink, teal. Each keeps at least 3:1 contrast against both a white and a
 * black page, so a mark reads in light and dark themes. Colour is never the only cue: patterns, shapes, dashes and text
 * say the same thing, and forced-colors mode replaces the colours with system ones.
 */
const PALETTE = [
  '#4F7CF0',
  '#D9702A',
  '#2FA36B',
  '#8B5CF6',
  '#DB2777',
  '#0891B2',
];
const hue = (i: number) => PALETTE[i % PALETTE.length];

const cellStyle = {
  textAlign: 'left',
  padding: '10px 12px',
  borderBottom: `1px solid ${soft}`,
  fontSize: 14,
  fontVariantNumeric: 'tabular-nums',
} as const;

type TableRow = {
  key: string;
  head: string;
  cells: Array<string | number | null>;
};

function DataTable(props: {
  caption: string;
  headings: string[];
  rows: TableRow[];
}) {
  return (
    <table style={{ borderCollapse: 'collapse', width: '100%' }}>
      <caption style={{ textAlign: 'left', color: muted, paddingBottom: 4 }}>
        {props.caption}
      </caption>
      <thead>
        <tr>
          {props.headings.map(h => (
            <th key={h} scope="col" style={cellStyle}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {props.rows.map(r => (
          <tr key={r.key}>
            <th scope="row" style={cellStyle}>
              {r.head}
            </th>
            {r.cells.map((c, i) => (
              <td key={i} style={cellStyle}>
                {c === null ? MISSING : c}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * The figure around every chart: a heading, a one-sentence summary of the main finding, the drawing, and a
 * "Show data table" button. Below 480 px the drawing is replaced by its table (FE-VIS-6).
 */
function ChartFrame(props: {
  id: string;
  title: string;
  summary: string;
  headings: string[];
  rows: TableRow[];
  legend?: ReactNode;
  children: ReactNode;
}) {
  const [shown, setShown] = useState(false);
  const cls = `chart-${props.id}`;
  return (
    <figure
      aria-labelledby={`${cls}-h`}
      style={{ margin: '0 0 20px' }}
      className={cls}
    >
      <style>{`@media (max-width: 480px) { .${cls} .visual { display: none; } .${cls} .data[hidden] { display: block; } }`}</style>
      <figcaption>
        <h3 id={`${cls}-h`} style={{ margin: '0 0 4px', fontSize: 15 }}>
          {props.title}
        </h3>
        <p style={{ margin: '0 0 8px', color: muted }}>{props.summary}</p>
      </figcaption>
      <div className="visual">
        {props.children}
        {props.legend}
      </div>
      <button
        type="button"
        aria-pressed={shown}
        onClick={() => setShown(s => !s)}
        style={{
          minHeight: 44,
          minWidth: 44,
          padding: '0 14px',
          margin: '8px 0',
        }}
      >
        {shown ? 'Hide data table' : 'Show data table'}
      </button>
      <div
        className="data"
        hidden={!shown}
        role="region"
        aria-label={`${props.title}, data table`}
        // a sideways-scrolling region must take focus so the keyboard can scroll it (WCAG 2.1.1, axe scrollable-region-focusable)
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
        style={{ overflowX: 'auto' }}
      >
        <DataTable
          caption={props.title}
          headings={props.headings}
          rows={props.rows}
        />
      </div>
    </figure>
  );
}

/** The accessible name, title and description of a drawing: the summary is its text alternative (FE-VIS-8). */
function Drawing(props: {
  title: string;
  summary: string;
  width: number;
  height: number;
  children: ReactNode;
}) {
  return (
    <svg
      role="img"
      aria-label={props.summary}
      viewBox={`0 0 ${props.width} ${props.height}`}
      style={{
        width: '100%',
        maxWidth: props.width,
        height: 'auto',
        display: 'block',
      }}
    >
      <title>{props.title}</title>
      <desc>{props.summary}</desc>
      <g aria-hidden="true">{props.children}</g>
    </svg>
  );
}

/** A horizontal bar chart. A missing value draws no bar and reads "not enough data" in the table. */
export function BarChart(props: {
  id: string;
  title: string;
  summary: string;
  itemLabel: string;
  valueLabel: string;
  rows: Array<{ label: string; value: number | null }>;
}) {
  const rowH = 32;
  const labelW = 170;
  const barW = 380;
  const max = Math.max(1, ...props.rows.map(r => r.value ?? 0));
  const height = props.rows.length * rowH + 8;
  return (
    <ChartFrame
      id={props.id}
      title={props.title}
      summary={props.summary}
      headings={[props.itemLabel, props.valueLabel]}
      rows={props.rows.map(r => ({
        key: r.label,
        head: r.label,
        cells: [r.value],
      }))}
    >
      <Drawing
        title={props.title}
        summary={props.summary}
        width={labelW + barW + 50}
        height={height}
      >
        {props.rows.map((r, i) => (
          <g key={r.label} transform={`translate(0 ${i * rowH + 4})`}>
            <text
              x={labelW - 8}
              y={18}
              textAnchor="end"
              fontSize={13}
              fill={ink}
            >
              {r.label}
            </text>
            <rect
              x={labelW}
              y={7}
              width={barW}
              height={14}
              rx={4}
              fill={soft}
            />
            {r.value !== null && (
              <>
                <rect
                  data-bar
                  x={labelW}
                  y={7}
                  width={(r.value / max) * barW}
                  height={14}
                  rx={4}
                  fill={hue(0)}
                />
                <text x={labelW + barW + 6} y={19} fontSize={13} fill={ink}>
                  {r.value}
                </text>
              </>
            )}
          </g>
        ))}
      </Drawing>
    </ChartFrame>
  );
}

export interface TrendSeries {
  label: string;
  points: Array<{ x: string; y: number | null }>;
}

const DASHES = [undefined, '8 4', '2 4', '10 3 2 3'];
const SHAPES = ['circle', 'square', 'triangle', 'diamond'] as const;

function Marker(props: {
  shape: (typeof SHAPES)[number];
  cx: number;
  cy: number;
  series: number;
}) {
  const { cx, cy } = props;
  const common = {
    'data-marker': props.shape,
    'data-series': props.series,
    fill: hue(props.series),
  };
  if (props.shape === 'circle')
    return <circle {...common} cx={cx} cy={cy} r={5} />;
  if (props.shape === 'square')
    return <rect {...common} x={cx - 5} y={cy - 5} width={10} height={10} />;
  const pts =
    props.shape === 'triangle'
      ? `${cx},${cy - 6} ${cx + 6},${cy + 5} ${cx - 6},${cy + 5}`
      : `${cx},${cy - 6} ${cx + 6},${cy} ${cx},${cy + 6} ${cx - 6},${cy}`;
  return <polygon {...common} points={pts} />;
}

/** A line chart of one or more series over the same x values. A gap is drawn as a gap, never as zero. */
export function TrendLine(props: {
  id: string;
  title: string;
  summary: string;
  xLabel: string;
  series: TrendSeries[];
}) {
  const W = 600;
  const H = 260;
  const left = 48;
  const right = 16;
  const top = 16;
  const bottom = 36;
  const xs = props.series[0].points.map(p => p.x);
  const max = Math.max(
    1,
    ...props.series.flatMap(s => s.points.map(p => p.y ?? 0)),
  );
  const px = (i: number) =>
    left + (i / Math.max(xs.length - 1, 1)) * (W - left - right);
  const py = (y: number) => H - bottom - (y / max) * (H - top - bottom);
  const step = Math.ceil(xs.length / 8);
  return (
    <ChartFrame
      id={props.id}
      title={props.title}
      summary={props.summary}
      headings={[props.xLabel, ...props.series.map(s => s.label)]}
      rows={xs.map((x, i) => ({
        key: x,
        head: x,
        cells: props.series.map(s => s.points[i].y),
      }))}
      legend={
        <ul
          aria-label="Series"
          style={{
            listStyle: 'none',
            padding: 0,
            margin: '4px 0',
            display: 'flex',
            flexWrap: 'wrap',
            gap: 16,
          }}
        >
          {props.series.map((s, si) => (
            <li
              key={s.label}
              style={{ display: 'flex', alignItems: 'center', gap: 6 }}
            >
              <svg width={36} height={14} aria-hidden="true">
                <line
                  x1={0}
                  x2={36}
                  y1={7}
                  y2={7}
                  stroke={hue(si)}
                  strokeWidth={2}
                  strokeDasharray={DASHES[si % 4]}
                />
                <Marker shape={SHAPES[si % 4]} cx={18} cy={7} series={si} />
              </svg>
              {s.label}
            </li>
          ))}
        </ul>
      }
    >
      <Drawing title={props.title} summary={props.summary} width={W} height={H}>
        <line x1={left} x2={left} y1={top} y2={H - bottom} stroke={ink} />
        <line
          x1={left}
          x2={W - right}
          y1={H - bottom}
          y2={H - bottom}
          stroke={ink}
        />
        <text
          x={left - 6}
          y={H - bottom + 4}
          textAnchor="end"
          fontSize={12}
          fill={ink}
        >
          0
        </text>
        <text
          x={left - 6}
          y={top + 4}
          textAnchor="end"
          fontSize={12}
          fill={ink}
        >
          {max}
        </text>
        {xs.map((x, i) =>
          i % step === 0 ? (
            <text
              key={x}
              data-x-label
              x={px(i)}
              y={H - 12}
              textAnchor="middle"
              fontSize={12}
              fill={ink}
            >
              {x}
            </text>
          ) : null,
        )}
        {props.series.map((s, si) => {
          const runs: Array<Array<[number, number]>> = [[]];
          s.points.forEach((p, i) => {
            if (p.y === null) runs.push([]);
            else runs[runs.length - 1].push([px(i), py(p.y)]);
          });
          return (
            <g key={s.label}>
              {runs
                .filter(r => r.length > 1)
                .map((r, ri) => (
                  <polyline
                    key={ri}
                    data-series={si}
                    points={r.map(([x, y]) => `${x},${y}`).join(' ')}
                    fill="none"
                    stroke={hue(si)}
                    strokeWidth={2}
                    strokeDasharray={DASHES[si % 4]}
                  />
                ))}
              {runs.flat().map(([x, y], mi) => (
                <Marker
                  key={mi}
                  shape={SHAPES[si % 4]}
                  cx={x}
                  cy={y}
                  series={si}
                />
              ))}
            </g>
          );
        })}
      </Drawing>
    </ChartFrame>
  );
}

/** A single value on a scale from 0 to `max`: a bar with the number and its meaning written out (FE-VIS-1). */
export function Gauge(props: {
  id: string;
  title: string;
  summary: string;
  label: string;
  value: number | null;
  max: number;
  /** one line that says what the number means */
  meaning: string;
}) {
  const W = 400;
  const barW = 320;
  const share = props.value === null ? 0 : Math.min(props.value / props.max, 1);
  return (
    <ChartFrame
      id={props.id}
      title={props.title}
      summary={props.summary}
      headings={['Measure', 'Value']}
      rows={[{ key: props.label, head: props.label, cells: [props.value] }]}
      legend={
        <p style={{ margin: '4px 0' }}>
          <strong>
            {props.value === null ? MISSING : `${props.value} of ${props.max}`}
          </strong>
          <br />
          {props.meaning}
        </p>
      }
    >
      <Drawing
        title={props.title}
        summary={props.summary}
        width={W}
        height={44}
      >
        <rect
          data-track
          x={8}
          y={12}
          width={barW}
          height={12}
          rx={6}
          fill={soft}
        />
        {props.value !== null && share > 0 && (
          <rect
            data-fill
            x={8}
            y={12}
            width={share * barW}
            height={12}
            rx={6}
            fill={hue(5)}
          />
        )}
        {[0, 0.25, 0.5, 0.75, 1].map(p => (
          <line
            key={p}
            x1={8 + p * barW}
            x2={8 + p * barW}
            y1={28}
            y2={34}
            stroke={muted}
          />
        ))}
        <text x={8 + barW + 6} y={28} fontSize={13} fill={ink}>
          {props.value === null ? '' : props.value}
        </text>
      </Drawing>
    </ChartFrame>
  );
}

/** Pattern marks on a coloured segment: a pale hairline, so it adds a cue without the weight of a black pattern. */
const HAIR = '#FFFFFF';
const LABEL_MIN = 64;
const PATTERNS = ['solid', 'stripes', 'dots', 'cross'] as const;

/** One bar split into labelled parts, each with its own pattern, with the values and shares listed (FE-VIS-1, FE-VIS-3). */
export function StackedBar(props: {
  id: string;
  title: string;
  summary: string;
  /** the unit of every value, as a plural noun, such as "hours" */
  unit: string;
  segments: Array<{ label: string; value: number | null }>;
}) {
  const total = props.segments.reduce((n, s) => n + (s.value ?? 0), 0);
  const share = (v: number | null) =>
    v === null || total === 0 ? null : Math.round((v / total) * 100);
  const barW = 520;
  let x = 8;
  const drawn = props.segments.flatMap((s, i) => {
    if (!s.value || total === 0) return [];
    const w = (s.value / total) * barW;
    const out = { s, i, x, w };
    x += w;
    return [out];
  });
  const unitHeading = props.unit.charAt(0).toUpperCase() + props.unit.slice(1);
  return (
    <ChartFrame
      id={props.id}
      title={props.title}
      summary={props.summary}
      headings={['Segment', unitHeading, 'Share']}
      rows={props.segments.map(s => ({
        key: s.label,
        head: s.label,
        cells: [s.value, share(s.value) === null ? null : `${share(s.value)}%`],
      }))}
      legend={
        <ul
          aria-label="Segments"
          style={{ listStyle: 'none', padding: 0, margin: '4px 0' }}
        >
          {props.segments.map((s, i) => (
            <li key={s.label}>
              <svg
                width={12}
                height={12}
                aria-hidden="true"
                style={{ marginRight: 6, verticalAlign: '-1px' }}
              >
                <rect width={12} height={12} rx={3} fill={hue(i)} />
              </svg>
              {s.value === null
                ? `${s.label}: ${MISSING}`
                : `${s.label}: ${s.value} ${props.unit} (${share(s.value)}%)`}
            </li>
          ))}
        </ul>
      }
    >
      <Drawing
        title={props.title}
        summary={props.summary}
        width={barW + 16}
        height={64}
      >
        <defs>
          <pattern
            id={`${props.id}-stripes`}
            width={8}
            height={8}
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <line
              x1={0}
              y1={0}
              x2={0}
              y2={8}
              stroke={HAIR}
              strokeOpacity={0.45}
              strokeWidth={2}
            />
          </pattern>
          <pattern
            id={`${props.id}-dots`}
            width={8}
            height={8}
            patternUnits="userSpaceOnUse"
          >
            <circle cx={4} cy={4} r={1.5} fill={HAIR} fillOpacity={0.55} />
          </pattern>
          <pattern
            id={`${props.id}-cross`}
            width={8}
            height={8}
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M0 0 L8 8 M8 0 L0 8"
              stroke={HAIR}
              strokeOpacity={0.45}
              strokeWidth={1}
            />
          </pattern>
        </defs>
        <clipPath id={`${props.id}-clip`}>
          <rect x={8} y={22} width={barW} height={20} rx={10} />
        </clipPath>
        <g clipPath={`url(#${props.id}-clip)`}>
          {drawn.map(d => {
            const pattern = PATTERNS[d.i % 4];
            return (
              <g key={d.s.label}>
                <rect
                  data-segment-colour
                  x={d.x + 1}
                  y={22}
                  width={Math.max(d.w - 2, 0)}
                  height={20}
                  fill={hue(d.i)}
                />
                <rect
                  data-segment
                  data-pattern={pattern}
                  x={d.x + 1}
                  y={22}
                  width={Math.max(d.w - 2, 0)}
                  height={20}
                  fill={
                    pattern === 'solid'
                      ? 'none'
                      : `url(#${props.id}-${pattern})`
                  }
                />
              </g>
            );
          })}
        </g>
        {drawn
          .filter(d => d.w >= LABEL_MIN)
          .map(d => (
            <g key={d.s.label} data-segment-label>
              <text
                x={d.x + 4}
                y={14}
                fontSize={13}
                fontWeight={700}
                fill={ink}
              >
                {`${d.s.value} · ${share(d.s.value)}%`}
              </text>
              {d.w >= d.s.label.length * 6.5 && (
                <text x={d.x + 4} y={58} fontSize={12} fill={muted}>
                  {d.s.label}
                </text>
              )}
            </g>
          ))}
      </Drawing>
    </ChartFrame>
  );
}

/** Rows as cells whose fill follows the value, with the value written beside each cell and the table sorted from the largest (FE-VIS-1). */
export function Heatmap(props: {
  id: string;
  title: string;
  summary: string;
  itemLabel: string;
  valueLabel: string;
  rows: Array<{ label: string; value: number | null }>;
}) {
  const sorted = [...props.rows].sort(
    (a, b) =>
      (b.value ?? -1) - (a.value ?? -1) || a.label.localeCompare(b.label),
  );
  const shown = sorted.filter(r => r.value !== null) as Array<{
    label: string;
    value: number;
  }>;
  const max = Math.max(1, ...shown.map(r => r.value));
  const rowH = 30;
  const labelW = 260;
  const cellW = 160;
  return (
    <ChartFrame
      id={props.id}
      title={props.title}
      summary={props.summary}
      headings={[props.itemLabel, props.valueLabel]}
      rows={sorted.map(r => ({
        key: r.label,
        head: r.label,
        cells: [r.value],
      }))}
    >
      <Drawing
        title={props.title}
        summary={props.summary}
        width={labelW + cellW + 90}
        height={shown.length * rowH + 8}
      >
        {shown.map((r, i) => (
          <g key={r.label} transform={`translate(0 ${i * rowH + 4})`}>
            <text
              x={labelW - 8}
              y={19}
              textAnchor="end"
              fontSize={13}
              fill={ink}
            >
              {r.label}
            </text>
            <rect
              x={labelW}
              y={3}
              width={cellW}
              height={22}
              rx={4}
              fill={soft}
            />
            <rect
              data-cell-fill
              x={labelW}
              y={3}
              width={cellW}
              height={22}
              rx={4}
              fill={hue(1)}
              fillOpacity={0.15 + 0.7 * (r.value / max)}
            />
            <text
              data-cell
              x={labelW + cellW + 8}
              y={19}
              fontSize={13}
              fill={ink}
            >
              {r.value}
            </text>
          </g>
        ))}
      </Drawing>
    </ChartFrame>
  );
}

/** One sentence that states the main finding of a set of counts, for the chart's text alternative (FE-VIS-2). */
export function countSummary(
  noun: string,
  rows: Array<{ label: string; value: number }>,
): string {
  const total = rows.reduce((sum, r) => sum + r.value, 0);
  if (total === 0) return `There are no ${noun} yet.`;
  const top = rows.reduce((a, b) => (b.value > a.value ? b : a));
  return `${top.label} is the largest group, with ${top.value} of ${total} ${noun}.`;
}
