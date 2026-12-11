import { useId, useState } from 'react';
import { useSearch } from '@backstage/plugin-search-react';
import { FACET_GROUPS, chipText, type Facet } from './searchFacets';

type Filters = Record<string, unknown>;

/** Adds or takes away one value of a filter, keeping the others (SRCH-FE-3). Filters without a value are removed. */
function toggled(filters: Filters, field: string, value: string | boolean) {
  const next = { ...filters };
  const now = next[field];
  if (typeof value === 'boolean') {
    if (now === value) delete next[field];
    else next[field] = value;
    return next;
  }
  const list = Array.isArray(now) ? (now as string[]) : [];
  const rest = list.filter(v => v !== value);
  if (rest.length === list.length) rest.push(value);
  if (rest.length) next[field] = rest;
  else delete next[field];
  return next;
}

function Group(props: {
  title: string;
  facets: Facet[];
  filters: Filters;
  change: (update: (f: Filters) => Filters) => void;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <section>
      <h3 style={{ margin: 0 }}>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
          style={{ minHeight: 44, width: '100%', textAlign: 'left' }}
        >
          {props.title}
        </button>
      </h3>
      <div id={id} hidden={!open}>
        {props.facets.map(f => (
          <FacetField key={f.field} facet={f} {...props} />
        ))}
      </div>
    </section>
  );
}

function FacetField(props: {
  facet: Facet;
  filters: Filters;
  change: (update: (f: Filters) => Filters) => void;
}) {
  const { facet, filters, change } = props;
  if (facet.type === 'text') {
    const current = filters[facet.field];
    return (
      <label style={{ display: 'block', minHeight: 44 }}>
        {facet.label}
        <input
          type="text"
          value={typeof current === 'string' ? current : ''}
          onChange={e => {
            const v = e.target.value.trim();
            change(f => {
              const next = { ...f };
              if (v) next[facet.field] = v;
              else delete next[facet.field];
              return next;
            });
          }}
          style={{ display: 'block', minHeight: 32 }}
        />
      </label>
    );
  }
  if (facet.type === 'flag')
    return (
      <label style={{ display: 'flex', gap: 8, minHeight: 44, alignItems: 'center' }}>
        <input
          type="checkbox"
          checked={filters[facet.field] === true}
          onChange={() => change(f => toggled(f, facet.field, true))}
        />
        {facet.label}
      </label>
    );
  const chosen = filters[facet.field];
  return (
    <fieldset style={{ border: 0, padding: 0 }}>
      <legend>{facet.label}</legend>
      {facet.options.map(o => (
        <label
          key={o.value}
          style={{ display: 'flex', gap: 8, minHeight: 44, alignItems: 'center' }}
        >
          <input
            type="checkbox"
            checked={Array.isArray(chosen) && chosen.includes(o.value)}
            onChange={() => change(f => toggled(f, facet.field, o.value))}
          />
          {o.label}
        </label>
      ))}
    </fieldset>
  );
}

/** The chips of the active filters, each as text with a button to take it away (SRCH-FE-4). */
function Chips(props: {
  filters: Filters;
  change: (update: (f: Filters) => Filters) => void;
}) {
  const chips = Object.entries(props.filters).flatMap(([field, value]) =>
    (Array.isArray(value) ? value : [value]).map(v => ({
      field,
      value: v as string | boolean,
      text: chipText(field, v as string | boolean),
    })),
  );
  if (!chips.length) return null;
  return (
    <>
      <ul aria-label="Active filters" style={{ listStyle: 'none', padding: 0 }}>
        {chips.map(c => (
          <li key={`${c.field}:${String(c.value)}`}>
            {c.text}{' '}
            <button
              type="button"
              aria-label={`Remove filter ${c.text}`}
              style={{ minWidth: 44, minHeight: 44 }}
              onClick={() =>
                props.change(f =>
                  typeof c.value === 'boolean' || typeof f[c.field] === 'string'
                    ? Object.fromEntries(
                        Object.entries(f).filter(([k]) => k !== c.field),
                      )
                    : toggled(f, c.field, c.value),
                )
              }
            >
              ×
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

/**
 * The facets of decision search: ten groups, each an accordion with `aria-expanded`, the active filters as chips,
 * and the number of results in a live region (SRCH-FE-3, SRCH-FE-4, SRCH-FE-6).
 */
export function DecisionFacets(props: { className?: string }) {
  const { filters, setFilters, result } = useSearch();
  const change = (update: (f: Filters) => Filters) =>
    setFilters(f => update(f as Filters) as never);
  const count = result.value?.numberOfResults;
  return (
    <div className={props.className}>
      <div role="status" aria-live="polite">
        {count === undefined
          ? ''
          : `${count} ${count === 1 ? 'result' : 'results'}`}
      </div>
      <Chips filters={filters as Filters} change={change} />
      {Object.keys(filters).length > 0 && (
        <button
          type="button"
          style={{ minHeight: 44 }}
          onClick={() => setFilters({})}
        >
          Clear all
        </button>
      )}
      {FACET_GROUPS.map(g => (
        <Group
          key={g.title}
          title={g.title}
          facets={g.facets}
          filters={filters as Filters}
          change={change}
        />
      ))}
    </div>
  );
}
