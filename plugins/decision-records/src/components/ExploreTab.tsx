import { useApi } from '@backstage/core-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import type { Entity } from '@backstage/catalog-model';
import { FormEvent, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAsync } from './useAsync';
import { decisionRecordsApiRef } from '../api/DecisionRecordsClient';
import { entityPath } from './entityLink';
import { categoryLabel, statusLabel } from './statusLabel';
import { Notice, Panel, StatusPill, Table, Td } from './ui';

/** The repository a record lives in, from `github.com/acme/payments-api` to `acme/payments-api`. */
const repoName = (repo: string) => repo.split('/').slice(1).join('/') || repo;

/** Only web addresses become links; a record's content never decides what a link does. */
const webUrl = (url: string | undefined) =>
  url && /^https?:\/\//.test(url) ? url : undefined;

/** Where a record comes from: its repository, linked to the file, and whether the repository is central. */
function SourceCell({ entity }: { entity: Entity }) {
  const repo = entity.metadata.annotations?.['decisions.backstage.io/repo'];
  if (!repo) return <span>unknown source</span>;
  const href = webUrl(entity.metadata.annotations?.['backstage.io/view-url']);
  const where =
    (entity.spec as { location?: string } | undefined)?.location === 'central'
      ? 'central repository'
      : 'service repository';
  return (
    <>
      {href ? (
        <a href={href} target="_blank" rel="noopener noreferrer">
          {repoName(repo)}
        </a>
      ) : (
        <span>{repoName(repo)}</span>
      )}
      <div>{where}</div>
    </>
  );
}

/** When a record last changed: the last commit in git, else the record's own date, else it says so. */
function UpdatedCell({
  lastCommitAt,
  date,
}: {
  lastCommitAt: string | undefined;
  date: string | undefined;
}) {
  const when = lastCommitAt ?? date;
  if (!when) return <span style={{ whiteSpace: 'nowrap' }}>not recorded</span>;
  return (
    <time dateTime={when} style={{ whiteSpace: 'nowrap' }}>
      {when.slice(0, 10)}
    </time>
  );
}

const PAGE = 25;
/** The catalog matches a search term only against the fields it is told to; without these it misses titles. */
const SEARCH_FIELDS = [
  'metadata.title',
  'metadata.name',
  'metadata.description',
  'metadata.tags',
];
const KINDS = ['ADR', 'RFC'];
const FIELDS = [
  'kind',
  'metadata.name',
  'metadata.namespace',
  'metadata.title',
  'spec.number',
  'spec.status',
  'spec.statusCategory',
  'spec.org',
  'spec.owner',
  'spec.template',
  'spec.date',
  'spec.location',
  'spec.activity.lastCommitAt',
  'metadata.annotations',
];
/** One facet group: its URL parameter, the catalog field it filters and its heading. */
const GROUPS = [
  { param: 'kind', field: 'kind', title: 'Kind' },
  { param: 'status', field: 'spec.statusCategory', title: 'Status' },
  { param: 'org', field: 'spec.org', title: 'Org' },
  { param: 'template', field: 'spec.template', title: 'Template' },
  { param: 'tag', field: 'metadata.tags', title: 'Tags' },
] as const;
const FACET_FIELDS = GROUPS.map(g => g.field);
/** The default sort uses a field every record has, because the catalog leaves out entities missing the sort field. */
const SORTS = {
  name: { field: 'metadata.name', order: 'asc', label: 'Name' },
  dated: {
    field: 'spec.date',
    order: 'desc',
    label: 'Decision date (dated records only)',
  },
} as const;
type SortId = keyof typeof SORTS;
const SHOWN_PER_GROUP = 10;
const RESET_PARAMS = ['q', 'sort', ...GROUPS.map(g => g.param)];

type Facets = Record<string, Array<{ value: string; count: number }>>;

const last = (ref: unknown) =>
  String(ref ?? '')
    .split('/')
    .pop() || 'none';

/** Searchable, filterable list of every ADR and RFC, paged from the catalog (ADR011). Filters live in the URL. */
export function ExploreTab() {
  const catalog = useApi(catalogApiRef);
  const records = useApi(decisionRecordsApiRef);
  const units = useAsync(() => records.orgUnits(), [records]);
  const [params, setParams] = useSearchParams();

  const term = params.get('q') ?? '';
  const sort: SortId =
    (params.get('sort') as SortId) in SORTS
      ? (params.get('sort') as SortId)
      : 'name';
  const selected = Object.fromEntries(
    GROUPS.map(g => [g.param, params.getAll(g.param)]),
  );
  const queryKey = JSON.stringify([term, sort, selected]);

  const [draft, setDraft] = useState(term);
  useEffect(() => setDraft(term), [term]);

  const update = (change: (next: URLSearchParams) => void) => {
    const next = new URLSearchParams(params);
    change(next);
    setParams(next);
  };
  const toggle = (param: string, value: string) =>
    update(next => {
      const current = next.getAll(param);
      next.delete(param);
      (current.includes(value)
        ? current.filter(v => v !== value)
        : [...current, value]
      ).forEach(v => next.append(param, v));
    });
  const reset = () => update(next => RESET_PARAMS.forEach(p => next.delete(p)));

  const [facets, setFacets] = useState<Facets>({});
  const [facetError, setFacetError] = useState<Error>();
  useEffect(() => {
    let cancelled = false;
    catalog
      .getEntityFacets({ filter: { kind: KINDS }, facets: FACET_FIELDS })
      .then(r => !cancelled && setFacets(r.facets))
      .catch(e => !cancelled && setFacetError(e));
    return () => {
      cancelled = true;
    };
  }, [catalog]);

  const [items, setItems] = useState<Entity[]>([]);
  const [total, setTotal] = useState(0);
  const [next, setNext] = useState<string>();
  const [page, setPage] = useState<{ key: string; cursor: string }>();
  const [error, setError] = useState<Error>();
  const [loading, setLoading] = useState(true);
  const cursor = page?.key === queryKey ? page.cursor : undefined;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const filter: Record<string, string[]> = {
      kind: selected.kind.length ? selected.kind : KINDS,
    };
    GROUPS.slice(1).forEach(g => {
      if (selected[g.param].length) filter[g.field] = selected[g.param];
    });
    catalog
      .queryEntities({
        filter,
        fields: FIELDS,
        limit: PAGE,
        orderFields: [{ field: SORTS[sort].field, order: SORTS[sort].order }],
        ...(cursor ? { cursor } : {}),
        ...(term ? { fullTextFilter: { term, fields: SEARCH_FIELDS } } : {}),
      } as never)
      .then(r => {
        if (cancelled) return;
        setItems(prev => (cursor ? [...prev, ...r.items] : r.items));
        setTotal(r.totalItems);
        setNext(r.pageInfo.nextCursor);
        setError(undefined);
      })
      .catch(e => !cancelled && setError(e))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
    // queryKey stands for term, sort and the selected facets
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog, queryKey, cursor]);

  const orgName = (ref: string) =>
    units.value?.find(u => `group:default/${u.id}` === ref)?.name ?? ref;
  const label = (param: string, value: string) => {
    if (param === 'status') return categoryLabel(value);
    if (param === 'org') return orgName(value);
    return value;
  };

  const chips = [
    ...(term
      ? [
          {
            title: 'Search',
            text: term,
            remove: () => update(n => n.delete('q')),
          },
        ]
      : []),
    ...GROUPS.flatMap(g =>
      selected[g.param].map(value => ({
        title: g.title,
        text: label(g.param, value),
        remove: () => toggle(g.param, value),
      })),
    ),
  ];

  const submit = (e: FormEvent) => {
    e.preventDefault();
    update(n => (draft ? n.set('q', draft) : n.delete('q')));
  };

  return (
    <div
      style={{
        // Filters and results sit side by side when there is room and stack when there is not (FE-VIS-11).
        display: 'flex',
        flexWrap: 'wrap',
        gap: 24,
        alignItems: 'flex-start',
        padding: 24,
      }}
    >
      <aside aria-label="Filters" style={{ flex: '1 1 200px', maxWidth: 260 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <h2 style={{ fontSize: '1.1rem', margin: 0 }}>Filters</h2>
          <button
            type="button"
            onClick={reset}
            style={{ minHeight: 44, minWidth: 44 }}
          >
            Reset
          </button>
        </div>
        {facetError && (
          <Notice kind="error">
            Could not load filters: {facetError.message}
          </Notice>
        )}
        {GROUPS.map(g => (
          <fieldset
            key={g.param}
            style={{ border: 0, padding: 0, margin: '16px 0' }}
          >
            <legend style={{ fontWeight: 700 }}>{g.title}</legend>
            {(facets[g.field] ?? []).slice(0, SHOWN_PER_GROUP).map(f => (
              <label
                key={f.value}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  minHeight: 44,
                }}
              >
                <input
                  type="checkbox"
                  checked={selected[g.param].includes(f.value)}
                  onChange={() => toggle(g.param, f.value)}
                />
                <span style={{ flex: 1 }}>{label(g.param, f.value)}</span>{' '}
                <span>{f.count}</span>
              </label>
            ))}
          </fieldset>
        ))}
      </aside>

      <div style={{ flex: '999 1 min(100%, 420px)', minWidth: 0 }}>
        <div
          style={{
            display: 'flex',
            gap: 12,
            flexWrap: 'wrap',
            alignItems: 'end',
            marginBottom: 12,
          }}
        >
          <form
            onSubmit={submit}
            role="search"
            style={{ display: 'flex', gap: 8, alignItems: 'end', flex: 1 }}
          >
            <label style={{ display: 'grid', gap: 4, flex: 1 }}>
              <span>Search decisions</span>
              <input
                type="search"
                value={draft}
                onChange={e => setDraft(e.target.value)}
                style={{ minHeight: 44 }}
              />
            </label>
            <button type="submit" style={{ minHeight: 44, minWidth: 44 }}>
              Search
            </button>
          </form>
          <label style={{ display: 'grid', gap: 4 }}>
            <span>Sort</span>
            <select
              value={sort}
              onChange={e => update(n => n.set('sort', e.target.value))}
              style={{ minHeight: 44 }}
            >
              {Object.entries(SORTS).map(([id, s]) => (
                <option key={id} value={id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {chips.length > 0 && (
          <ul
            aria-label="Active filters"
            style={{
              display: 'flex',
              gap: 8,
              flexWrap: 'wrap',
              listStyle: 'none',
              padding: 0,
            }}
          >
            {chips.map(c => (
              <li key={`${c.title}:${c.text}`}>
                <span>
                  {c.title}: {c.text}
                </span>
                <button
                  type="button"
                  aria-label={`Remove filter ${c.title}: ${c.text}`}
                  onClick={c.remove}
                  style={{ minHeight: 44, minWidth: 44 }}
                >
                  <span aria-hidden="true">✕</span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {error && (
          <Notice kind="error">Could not load records: {error.message}</Notice>
        )}
        <Panel id="records" title="Decision records">
          {items.length > 0 && (
            <Table
              caption={`Showing ${items.length} of ${total} records`}
              columns={[
                'Record',
                'Status',
                'Org / owner',
                'Template',
                'Source',
                'Updated',
              ]}
            >
              {items.map(e => {
                const ns = e.metadata.namespace ?? 'default';
                const spec = e.spec as Record<string, string | undefined>;
                const lastCommitAt = (
                  e.spec as { activity?: { lastCommitAt?: string } }
                ).activity?.lastCommitAt;
                return (
                  <tr key={`${e.kind}/${ns}/${e.metadata.name}`}>
                    <Td>
                      <Link
                        to={entityPath(`${e.kind}:${ns}/${e.metadata.name}`)}
                      >
                        {e.metadata.title ?? e.metadata.name}
                      </Link>
                      <div>{e.kind}</div>
                    </Td>
                    <Td>
                      <StatusPill
                        label={statusLabel(spec.status, spec.statusCategory)}
                        category={spec.statusCategory}
                      />
                    </Td>
                    <Td>
                      {last(spec.org)} / {last(spec.owner)}
                    </Td>
                    <Td>
                      <span style={{ whiteSpace: 'nowrap' }}>
                        {spec.template ?? 'no template'}
                      </span>
                    </Td>
                    <Td>
                      <SourceCell entity={e} />
                    </Td>
                    <Td>
                      <UpdatedCell
                        lastCommitAt={lastCommitAt}
                        date={spec.date}
                      />
                    </Td>
                  </tr>
                );
              })}
            </Table>
          )}
          {!loading && !error && items.length === 0 && (
            <Notice kind="info">
              <strong>No decisions match these filters</strong>
              <span style={{ display: 'block' }}>
                Try removing a filter, or record a new decision.
              </span>
              <button
                type="button"
                onClick={reset}
                style={{ minHeight: 44, minWidth: 44 }}
              >
                Reset filters
              </button>{' '}
              <Link to="/decisions/new">Record a new decision</Link>
            </Notice>
          )}
          {loading && <Notice kind="info">Loading records…</Notice>}
          {next && !loading && (
            <button
              type="button"
              onClick={() => setPage({ key: queryKey, cursor: next })}
              style={{ minHeight: 44, minWidth: 44, marginTop: 12 }}
            >
              Show more
            </button>
          )}
        </Panel>
      </div>
    </div>
  );
}
