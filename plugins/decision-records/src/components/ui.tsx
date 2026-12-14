import {
  ButtonHTMLAttributes,
  CSSProperties,
  ReactNode,
  createContext,
  useContext,
  useMemo,
  useState,
} from 'react';
import { Link, type LinkProps } from 'react-router-dom';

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

/** The header of an accordion item: a button with `aria-expanded` and a chevron that turns (SRCH-FE-6). */
export function DisclosureButton(props: {
  open: boolean;
  controls: string;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-expanded={props.open}
      aria-controls={props.controls}
      onClick={props.onToggle}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        width: '100%',
        minHeight: 44,
        padding: '0 4px',
        background: 'transparent',
        border: 0,
        borderBottom: `1px solid ${colors.hairline}`,
        color: colors.text,
        font: 'inherit',
        fontWeight: 600,
        textAlign: 'left',
        cursor: 'pointer',
      }}
    >
      {props.children}
      <svg
        aria-hidden="true"
        focusable="false"
        width="16"
        height="16"
        viewBox="0 0 16 16"
        style={{
          flexShrink: 0,
          transform: props.open ? 'rotate(180deg)' : 'rotate(0deg)',
        }}
      >
        <path
          d="M3 6l5 5 5-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}

/** A button that looks like one, takes its colours from the theme, and is at least 44 px square (ADR017). */
export function ActionButton(
  props: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'style' | 'type'> & {
    narrow?: boolean;
  },
) {
  const { narrow, ...rest } = props;
  return (
    <button
      type="button"
      {...rest}
      style={{
        minHeight: 44,
        minWidth: narrow ? 44 : undefined,
        padding: narrow ? 0 : '0 16px',
        border: `1px solid ${colors.border}`,
        borderRadius: 8,
        background: colors.surface,
        color: colors.text,
        font: 'inherit',
        fontWeight: 500,
        cursor: 'pointer',
      }}
    />
  );
}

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

type SortState = { id: string; descending?: boolean } | undefined;
const ariaSort = (sort: SortState, id: string) => {
  if (sort?.id !== id) return 'none';
  return sort.descending ? 'descending' : 'ascending';
};
const arrow = (sort: SortState, id: string) => {
  if (sort?.id !== id) return ' ↕';
  return sort.descending ? ' ▼' : ' ▲';
};

/** How tables start, by table id: sorted by a column, and without some columns (FE-TBL-2). */
export type TableSettings = Record<
  string,
  { defaultSort?: { column: string; descending?: boolean }; hide?: string[] }
>;
const TableSettingsContext = createContext<TableSettings>({});
export const TableSettingsProvider = (props: {
  settings: TableSettings;
  children: ReactNode;
}) => (
  <TableSettingsContext.Provider value={props.settings}>
    {props.children}
  </TableSettingsContext.Provider>
);

export interface DataColumn<T> {
  id: string;
  label: string;
  numeric?: boolean;
  /** what the column sorts and searches by: a number sorts as a number */
  value: (row: T) => string | number;
  /** what to show in the cell; the value itself when left out */
  render?: (row: T) => ReactNode;
}

const control: CSSProperties = {
  minHeight: 44,
  minWidth: 44,
  font: 'inherit',
  color: 'inherit',
};

/**
 * A table the reader can sort and search (FE-TBL-1). Sorting is a real button in each heading with `aria-sort`; the
 * search box is labelled; both announce their result in one polite live region.
 */
export function DataTable<T>(props: {
  /** names the table in the settings (`decisionRecords.tables.<id>`, FE-TBL-2) */
  id?: string;
  caption: string;
  columns: DataColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  defaultSort?: { id: string; descending?: boolean };
  /** more rows can still be loaded, so sorting and searching see only part of the list */
  more?: boolean;
}) {
  const setting = useContext(TableSettingsContext)[props.id ?? ''];
  const hidden = setting?.hide ?? [];
  const columns = props.columns.filter(
    (c, i) => i === 0 || !hidden.includes(c.id),
  );
  const configured = setting?.defaultSort
    ? {
        id: setting.defaultSort.column,
        descending: setting.defaultSort.descending,
      }
    : props.defaultSort;
  const [chosen, setChosen] = useState<SortState>();
  const first = columns.some(c => c.id === configured?.id)
    ? configured
    : undefined;
  const sort = chosen ?? first;
  const [query, setQuery] = useState('');
  const [note, setNote] = useState('');
  const by = columns.find(c => c.id === sort?.id);
  const needle = query.trim().toLowerCase();
  const shown = useMemo(() => {
    const found = needle
      ? props.rows.filter(r =>
          columns.some(c => String(c.value(r)).toLowerCase().includes(needle)),
        )
      : props.rows;
    if (!by) return found;
    const dir = sort?.descending ? -1 : 1;
    const keyed = found.map(r => ({ r, k: by.value(r) }));
    keyed.sort((a, b) =>
      typeof a.k === 'number' && typeof b.k === 'number'
        ? dir * (a.k - b.k)
        : dir *
          String(a.k).localeCompare(String(b.k), undefined, { numeric: true }),
    );
    return keyed.map(x => x.r);
  }, [props.rows, columns, needle, by, sort?.descending]);

  const sortBy = (c: DataColumn<T>) => {
    const descending = sort?.id === c.id && !sort.descending;
    setChosen({ id: c.id, descending });
    setNote(
      `Sorted by ${c.label}, ${descending ? 'descending' : 'ascending'}.`,
    );
  };
  const counts = needle
    ? `${shown.length} of ${props.rows.length} rows shown.`
    : '';

  return (
    <div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <input
          type="search"
          aria-label={`Search ${props.caption}`}
          placeholder="Search"
          value={query}
          onChange={e => setQuery(e.target.value)}
          style={{ ...control, padding: '0 10px', minWidth: 220 }}
        />
        {query && (
          <button
            type="button"
            style={control}
            onClick={() => {
              setQuery('');
              setNote('');
            }}
          >
            Clear search
          </button>
        )}
      </div>
      <p role="status" style={{ margin: '6px 0', color: colors.muted }}>
        {[note, counts].filter(Boolean).join(' ')}
      </p>
      {props.more && (
        <p style={{ margin: '0 0 6px', color: colors.muted }}>
          Sorting and searching cover only the {props.rows.length} rows loaded
          so far. Choose Show more to load the rest.
        </p>
      )}
      {shown.length === 0 ? (
        <p>No row matches “{query.trim()}”.</p>
      ) : (
        <div
          role="region"
          aria-label={`${props.caption}, table`}
          // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
          tabIndex={0}
          style={{ overflowX: 'auto' }}
        >
          <table style={table}>
            <caption
              style={{
                textAlign: 'left',
                color: colors.muted,
                paddingBottom: 4,
              }}
            >
              {props.caption}
            </caption>
            <thead>
              <tr>
                {columns.map(c => (
                  <th
                    key={c.id}
                    scope="col"
                    style={headCell}
                    aria-sort={ariaSort(sort, c.id)}
                  >
                    <button
                      type="button"
                      onClick={() => sortBy(c)}
                      style={{
                        ...control,
                        ...headCell,
                        border: 0,
                        background: 'none',
                        cursor: 'pointer',
                        padding: 0,
                      }}
                    >
                      {c.label}
                      <span aria-hidden="true">{arrow(sort, c.id)}</span>
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map(r => (
                <tr key={props.rowKey(r)}>
                  {columns.map(c => (
                    <Td key={c.id} numeric={c.numeric}>
                      {c.render ? c.render(r) : c.value(r)}
                    </Td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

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

/**
 * A link to a page of the app. It is underlined and keeps the colour of the text round it, which holds in a light and a
 * dark theme and tells a link from its text by more than colour (T-FE-A11Y-1, WCAG 1.4.1).
 */
/** The look of every link in the plugin: underlined, so colour is not the only thing that tells it from the text (WCAG 1.4.1). */
export const LINK_STYLE = {
  textDecoration: 'underline',
  textUnderlineOffset: 2,
} as const;

export function TextLink(props: LinkProps) {
  const { style, ...rest } = props;
  return (
    <Link {...rest} style={{ ...LINK_STYLE, ...style }} />
  );
}

/** Only web addresses become links; a record's content never decides what a link does (T-FE-SEC-1). */
export const webUrl = (url: string | undefined) =>
  url && /^https?:\/\//i.test(url) ? url : undefined;

/** A link to a web address, or the text alone when the address is anything else, such as `javascript:`. */
export function SafeLink(props: {
  href: string | undefined;
  children: ReactNode;
}) {
  const href = webUrl(props.href);
  return href ? (
    <a href={href} rel="noopener noreferrer" style={LINK_STYLE}>
      {props.children}
    </a>
  ) : (
    <>{props.children}</>
  );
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

/** A label with a select beside it, centred on one line and as tall as a touch target (FE-DASH-6). */
export function SelectField(props: {
  label: string;
  value: string;
  onChange(v: string): void;
  children: ReactNode;
}) {
  return (
    <label style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
      <span>{props.label}</span>
      <select
        value={props.value}
        onChange={e => props.onChange(e.target.value)}
        style={{ padding: 6, minHeight: 44 }}
      >
        {props.children}
      </select>
    </label>
  );
}

/** The organisation select, and any further control of the page beside it in the same row (FE-DASH-6). */
export function UnitSelect(props: {
  units: Array<{ id: string; name: string }>;
  value: string;
  onChange(v: string): void;
  children?: ReactNode;
}) {
  return (
    <div
      role="group"
      aria-label="Filters"
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: 16,
        alignItems: 'center',
        marginBottom: 12,
      }}
    >
      <SelectField
        label="Organisation"
        value={props.value}
        onChange={props.onChange}
      >
        <option value="">Whole company</option>
        {props.units.map(u => (
          <option key={u.id} value={u.id}>
            {u.name}
          </option>
        ))}
      </SelectField>
      {props.children}
    </div>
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
