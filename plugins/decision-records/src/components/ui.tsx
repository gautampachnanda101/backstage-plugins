import { CSSProperties, ReactNode } from 'react';

/** Shared, dependency-free building blocks. Semantic HTML first (WCAG 2.2 AA floor, AAA target: ADR017). */

// Colours come from the surrounding Backstage theme (light or dark): text inherits, and every other colour is
// derived from the text colour, so contrast holds in both. Nothing here may hard-code a light surface.
const colors = {
  text: 'inherit',
  muted: 'color-mix(in srgb, currentColor 80%, transparent)',
  border: 'color-mix(in srgb, currentColor 45%, transparent)',
  hairline: 'color-mix(in srgb, currentColor 16%, transparent)',
  surface: 'color-mix(in srgb, currentColor 4%, transparent)',
  track: 'color-mix(in srgb, currentColor 18%, transparent)',
  bar: '#3b82f6',
  error: '#e5484d',
};

const table: CSSProperties = { borderCollapse: 'collapse', width: '100%' };
const cell: CSSProperties = {
  textAlign: 'left',
  padding: '12px 14px',
  borderBottom: `1px solid ${colors.hairline}`,
  verticalAlign: 'middle',
  fontSize: 14,
};
const headCell: CSSProperties = {
  ...cell,
  fontSize: 12,
  fontWeight: 600,
  letterSpacing: '0.04em',
  textTransform: 'uppercase',
  color: colors.muted,
  borderBottom: `1px solid ${colors.border}`,
};

export function Panel(props: {
  title: string;
  id: string;
  children: ReactNode;
  description?: string;
}) {
  return (
    <section
      aria-labelledby={`${props.id}-h`}
      style={{
        border: `1px solid ${colors.hairline}`,
        borderRadius: 12,
        padding: 20,
        marginBottom: 20,
        background: colors.surface,
        color: colors.text,
        boxShadow:
          '0 1px 2px color-mix(in srgb, currentColor 10%, transparent)',
      }}
    >
      <h2
        id={`${props.id}-h`}
        style={{ margin: '0 0 8px', fontSize: 17, fontWeight: 600 }}
      >
        {props.title}
      </h2>
      {props.description && (
        <p style={{ margin: '0 0 12px', color: colors.muted }}>
          {props.description}
        </p>
      )}
      {props.children}
    </section>
  );
}

export function Table(props: {
  caption: string;
  columns: string[];
  children: ReactNode;
}) {
  return (
    <div
      role="region"
      aria-label={`${props.caption}, table`}
      // a sideways-scrolling region must take focus so the keyboard can scroll it (WCAG 2.1.1, axe scrollable-region-focusable)
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
      tabIndex={0}
      style={{ overflowX: 'auto' }}
    >
      <table style={table}>
        <caption
          style={{ textAlign: 'left', color: colors.muted, paddingBottom: 4 }}
        >
          {props.caption}
        </caption>
        <thead>
          <tr>
            {props.columns.map(c => (
              <th key={c} scope="col" style={headCell}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{props.children}</tbody>
      </table>
    </div>
  );
}

export const Td = (props: { children?: ReactNode; numeric?: boolean }) => (
  <td
    style={{
      ...cell,
      textAlign: props.numeric ? 'right' : 'left',
      fontVariantNumeric: 'tabular-nums',
    }}
  >
    {props.children}
  </td>
);

/** A small line of the last few values: a shape to glance at, with the change written out beside it (the text is the equivalent). */
function Sparkline(props: { values: number[] }) {
  const w = 120;
  const h = 28;
  const max = Math.max(...props.values);
  const min = Math.min(...props.values);
  const span = max - min || 1;
  const step = w / (props.values.length - 1);
  const pts = props.values.map(
    (v, i) =>
      `${(i * step).toFixed(1)},${(
        h -
        4 -
        ((v - min) / span) * (h - 8)
      ).toFixed(1)}`,
  );
  const last = pts[pts.length - 1].split(',');
  return (
    <svg
      aria-hidden="true"
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      style={{ display: 'block' }}
    >
      <polyline
        points={pts.join(' ')}
        fill="none"
        stroke={colors.bar}
        strokeWidth={2}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <circle cx={last[0]} cy={last[1]} r={3.5} fill={colors.bar} />
    </svg>
  );
}

export function Kpis(props: {
  items: Array<{
    label: string;
    value: string;
    hint?: string;
    /** the last values, oldest first (at least two), and the change in words: the text form of the line */
    trend?: { values: number[]; text: string };
  }>;
}) {
  return (
    <dl
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
        gap: 16,
        margin: 0,
      }}
    >
      {props.items.map(i => (
        <div
          key={i.label}
          style={{
            border: `1px solid ${colors.hairline}`,
            borderRadius: 12,
            padding: '14px 16px',
            display: 'grid',
            gap: 4,
          }}
        >
          <dt style={{ color: colors.muted, fontSize: 13 }}>{i.label}</dt>
          <dd
            style={{
              margin: 0,
              fontSize: 30,
              lineHeight: 1.1,
              fontWeight: 700,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {i.value}
          </dd>
          {i.hint && (
            <dd style={{ margin: 0, color: colors.muted, fontSize: 13 }}>
              {i.hint}
            </dd>
          )}
          {i.trend && (
            <dd style={{ margin: '4px 0 0' }}>
              <Sparkline values={i.trend.values} />
              <span style={{ color: colors.muted, fontSize: 13 }}>
                {i.trend.text}
              </span>
            </dd>
          )}
        </div>
      ))}
    </dl>
  );
}

/** A wait a person can read: hours up to two days, then days, then years with one decimal. */
export function readable(hours: number): string {
  if (hours < 48) return `${hours} h`;
  const days = hours / 24;
  if (days < 365) return `${Math.round(days * 10) / 10} days`;
  return `${(days / 365).toFixed(1)} years`;
}

export const pct = (v: number | null) => (v === null ? 'n/a' : `${v}%`);
export function num(v: number | null): string {
  if (v === null) return 'n/a';
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

export function Notice(props: { kind: 'error' | 'info'; children: ReactNode }) {
  return (
    <p
      role={props.kind === 'error' ? 'alert' : 'status'}
      style={{
        border: `2px solid ${
          props.kind === 'error' ? colors.error : colors.border
        }`,
        borderRadius: 8,
        padding: 12,
        color: colors.text,
      }}
    >
      {props.children}
    </p>
  );
}

export function UnitSelect(props: {
  units: Array<{ id: string; name: string }>;
  value: string;
  onChange(v: string): void;
}) {
  return (
    <label
      style={{
        display: 'inline-flex',
        gap: 8,
        alignItems: 'center',
        marginBottom: 12,
      }}
    >
      <span>Organisation</span>
      <select
        value={props.value}
        onChange={e => props.onChange(e.target.value)}
        style={{ padding: 6, minHeight: 44 }}
      >
        <option value="">Whole company</option>
        {props.units.map(u => (
          <option key={u.id} value={u.id}>
            {u.name}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Space around a sub-page, so content does not touch the sidebar. */
export function Page(props: { children: ReactNode }) {
  return <div style={{ padding: 24 }}>{props.children}</div>;
}

const PILL_HUES: Record<string, string> = {
  accepted: '#2e9d5b',
  open: '#3b82f6',
  rejected: '#e5484d',
  retired: '#8a8f98',
  superseded: '#d9822b',
};

/** A status as a coloured pill. The text always says the status, so colour is never the only signal. */
export function StatusPill(props: { label: string; category?: string }) {
  const hue = PILL_HUES[props.category ?? ''] ?? '#8a8f98';
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        padding: '2px 10px',
        borderRadius: 999,
        fontSize: 13,
        fontWeight: 600,
        whiteSpace: 'nowrap',
        border: `1px solid ${hue}`,
        background: `color-mix(in srgb, ${hue} 16%, transparent)`,
      }}
    >
      <span
        aria-hidden="true"
        style={{ width: 8, height: 8, borderRadius: 999, background: hue }}
      />
      {props.label}
    </span>
  );
}
