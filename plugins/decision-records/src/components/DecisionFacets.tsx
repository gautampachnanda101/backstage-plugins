import { useId, useState } from 'react';
import { identityApiRef, useApi } from '@backstage/core-plugin-api';
import { useSearch } from '@backstage/plugin-search-react';
import { decisionRecordsApiRef } from '../api/DecisionRecordsClient';
import type { SavedSearch } from '../api/types';
import { useAsync, useAsyncRetry } from './useAsync';
import { Notice } from './ui';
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
      <label
        style={{ display: 'flex', gap: 8, minHeight: 44, alignItems: 'center' }}
      >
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
          style={{
            display: 'flex',
            gap: 8,
            minHeight: 44,
            alignItems: 'center',
          }}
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

/** Saved searches: run one, delete your own, save the one on the page (SRCH-FE-4). */
function SavedSearches() {
  const api = useApi(decisionRecordsApiRef);
  const identity = useApi(identityApiRef);
  const { term, types, filters, setTerm, setTypes, setFilters } = useSearch();
  const me = useAsync(() => identity.getBackstageIdentity(), [identity]);
  const saved = useAsyncRetry(() => api.savedSearches.list(), [api]);
  const [form, setForm] = useState<{ name: string; shared: boolean }>();
  const [error, setError] = useState<string>();
  const run = (s: SavedSearch) => {
    setTerm(s.query.term ?? '');
    setTypes(s.query.types ?? []);
    setFilters((s.query.filters ?? {}) as never);
  };
  const save = async (f: { name: string; shared: boolean }) => {
    const name = f.name.trim();
    if (!name) {
      setError('Give the search a name');
      return;
    }
    try {
      await api.savedSearches.save({
        name,
        query: { term, types, filters },
        shared: f.shared,
      });
      setForm(undefined);
      setError(undefined);
      saved.retry();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <section>
      <h3 style={{ margin: 0 }}>Saved searches</h3>
      {saved.error && <Notice kind="error">{saved.error.message}</Notice>}
      <ul style={{ listStyle: 'none', padding: 0 }}>
        {(saved.value ?? []).map(s => (
          <li key={s.id}>
            <button
              type="button"
              style={{ minHeight: 44 }}
              onClick={() => run(s)}
            >
              {s.name}
            </button>
            {s.shared && ' (shared)'}
            {s.ownerRef === me.value?.userEntityRef && (
              <button
                type="button"
                aria-label={`Delete saved search ${s.name}`}
                style={{ minWidth: 44, minHeight: 44 }}
                onClick={async () => {
                  await api.savedSearches.remove(s.id);
                  saved.retry();
                }}
              >
                ×
              </button>
            )}
          </li>
        ))}
      </ul>
      {form ? (
        <div>
          <label>
            Name
            <input
              type="text"
              value={form.name}
              onChange={e => setForm({ ...form, name: e.target.value })}
              style={{ display: 'block', minHeight: 32 }}
            />
          </label>
          <label
            style={{
              display: 'flex',
              gap: 8,
              minHeight: 44,
              alignItems: 'center',
            }}
          >
            <input
              type="checkbox"
              checked={form.shared}
              onChange={() => setForm({ ...form, shared: !form.shared })}
            />
            Share with everyone
          </label>
          {error && <Notice kind="error">{error}</Notice>}
          <button
            type="button"
            style={{ minHeight: 44 }}
            onClick={() => save(form)}
          >
            Save
          </button>
          <button
            type="button"
            style={{ minHeight: 44 }}
            onClick={() => {
              setForm(undefined);
              setError(undefined);
            }}
          >
            Cancel
          </button>
        </div>
      ) : (
        <button
          type="button"
          style={{ minHeight: 44 }}
          onClick={() => setForm({ name: '', shared: false })}
        >
          Save search
        </button>
      )}
    </section>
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
      <SavedSearches />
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
