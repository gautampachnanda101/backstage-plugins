import { useApi } from '@backstage/core-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import type { Entity } from '@backstage/catalog-model';
import { FormEvent, ReactNode, useState } from 'react';
import { decisionRecordsApiRef } from '../api/DecisionRecordsClient';
import type { PublishOrg, PublishResult } from '../api/types';
import { entityPath } from './entityLink';
import { nameOf } from './PublishPanel';
import { useAsync } from './useAsync';
import { usePaged } from './usePaged';
import {
  ActionButton,
  DataTable,
  Notice,
  Page,
  Panel,
  SafeLink,
  SelectField,
  TextLink,
} from './ui';

const PAGE = 25;
/** The most records one request may name (BE-PUB-20). */
const MOST = 100;

const RESULT_WORDS: Record<PublishResult['status'], string> = {
  published: 'Published',
  'skipped-unchanged': 'Already up to date',
  refused: 'Refused',
  failed: 'Failed',
};

const toggled = <V,>(map: Map<string, V>, key: string, value: V) => {
  const next = new Map(map);
  if (!next.delete(key)) next.set(key, value);
  return next;
};

const row = {
  display: 'flex',
  gap: 8,
  alignItems: 'center',
  minHeight: 44,
} as const;

/** The org units as nested checkboxes (FE-PUB-3). A unit whose parent is not offered stands at the top. */
function UnitTree(props: {
  units: PublishOrg[];
  parent?: string;
  chosen: Map<string, string>;
  toggle: (id: string, name: string) => void;
}) {
  const offered = new Set(props.units.map(u => u.id));
  const here = props.units.filter(u =>
    props.parent
      ? u.parentId === props.parent
      : !u.parentId || !offered.has(u.parentId),
  );
  if (!here.length) return null;
  return (
    <ul style={{ listStyle: 'none', paddingLeft: props.parent ? 24 : 0 }}>
      {here.map(u => (
        <li key={u.id}>
          <label style={row}>
            <input
              type="checkbox"
              checked={props.chosen.has(u.id)}
              onChange={() => props.toggle(u.id, u.name)}
            />
            {u.name}
          </label>
          <UnitTree {...props} parent={u.id} />
        </li>
      ))}
    </ul>
  );
}

const refOf = (e: Entity) =>
  `${e.kind.toLowerCase()}:${e.metadata.namespace ?? 'default'}/${
    e.metadata.name
  }`;

/** Finds records by text, a page at a time, and keeps what is ticked across searches (FE-PUB-4). */
function RecordPicker(props: {
  chosen: Map<string, string>;
  toggle: (ref: string, title: string) => void;
}) {
  const catalog = useApi(catalogApiRef);
  const [draft, setDraft] = useState('');
  const [term, setTerm] = useState('');
  const found = usePaged(
    async cursor => {
      const r = await catalog.queryEntities({
        filter: { kind: ['ADR', 'RFC'] },
        fields: [
          'kind',
          'metadata.namespace',
          'metadata.name',
          'metadata.title',
        ],
        limit: PAGE,
        orderFields: [{ field: 'metadata.title', order: 'asc' }],
        ...(cursor ? { cursor } : {}),
        ...(term
          ? {
              fullTextFilter: {
                term,
                fields: ['metadata.title', 'metadata.name'],
              },
            }
          : {}),
      } as never);
      return {
        items: r.items,
        total: r.totalItems,
        nextCursor: r.pageInfo.nextCursor,
      };
    },
    [catalog, term],
  );
  const full = props.chosen.size >= MOST;
  const search = (e: FormEvent) => {
    e.preventDefault();
    setTerm(draft);
  };
  return (
    <>
      <form role="search" onSubmit={search} style={row}>
        <label style={row}>
          Find records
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
      {found.error && (
        <Notice kind="error">
          Could not list records: {found.error.message}
        </Notice>
      )}
      <ul style={{ listStyle: 'none', padding: 0 }}>
        {(found.items as Entity[]).map(e => {
          const ref = refOf(e);
          const title = e.metadata.title ?? e.metadata.name;
          return (
            <li key={ref}>
              <label style={row}>
                <input
                  type="checkbox"
                  checked={props.chosen.has(ref)}
                  disabled={full && !props.chosen.has(ref)}
                  onChange={() => props.toggle(ref, title)}
                />
                <span>
                  {title} <small>({ref})</small>
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      {found.more && (
        <ActionButton onClick={found.more}>Show more records</ActionButton>
      )}
      {full && <p>{MOST} records is the most in one go.</p>}
      {props.chosen.size > 0 && (
        <>
          <h3>Chosen records</h3>
          <ul>
            {[...props.chosen].map(([ref, title]) => (
              <li key={ref} style={row}>
                {title}
                <ActionButton
                  narrow
                  aria-label={`Remove ${title}`}
                  onClick={() => props.toggle(ref, title)}
                >
                  ×
                </ActionButton>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

function Results(props: { results: PublishResult[] }) {
  return (
    <DataTable
      caption="What happened to each record"
      rows={props.results}
      rowKey={r => r.entityRef}
      columns={[
        {
          id: 'record',
          label: 'Record',
          value: r => r.entityRef,
          render: r => (
            <TextLink to={`${entityPath(r.entityRef)}/decision`}>
              {r.entityRef}
            </TextLink>
          ),
        },
        { id: 'result', label: 'Result', value: r => RESULT_WORDS[r.status] },
        { id: 'reason', label: 'Reason', value: r => r.reason ?? '' },
        {
          id: 'page',
          label: 'Page',
          value: r => r.externalUrl ?? '',
          render: r =>
            r.externalUrl ? (
              <SafeLink href={r.externalUrl}>Open the page</SafeLink>
            ) : null,
        },
      ]}
    />
  );
}

const summary = (results: PublishResult[]) => {
  const count = (s: PublishResult['status']) =>
    results.filter(r => r.status === s).length;
  return `${count('published')} published, ${count(
    'skipped-unchanged',
  )} already up to date, ${count('refused')} refused, ${count(
    'failed',
  )} failed.`;
};

/** Publishes many records at once: those of whole org units, or ones picked by hand (FE-PUB-1 to FE-PUB-6). */
export function PublishTab() {
  const api = useApi(decisionRecordsApiRef);
  const targets = useAsync(() => api.publishTargets(), [api]);
  const [picked, setPicked] = useState<string>();
  const [by, setBy] = useState<'units' | 'records'>('units');
  const [units, setUnits] = useState(new Map<string, string>());
  const [records, setRecords] = useState(new Map<string, string>());
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<PublishResult[]>();
  const [failure, setFailure] = useState<string>();

  const enabled = targets.value?.publishers.filter(p => p.enabled) ?? [];
  const target = enabled.find(p => p.id === picked)?.id ?? enabled[0]?.id;

  const frame = (children: ReactNode) => (
    <Page>
      <Panel
        id="publish-many"
        title="Publish records"
        description="Copies records to another system as read-only pages. Git stays the source of truth."
      >
        {children}
      </Panel>
      {results && results.length > 0 && <Results results={results} />}
    </Page>
  );

  if (targets.error)
    return frame(
      <Notice kind="error">Cannot publish: {targets.error.message}</Notice>,
    );
  if (!targets.value) return frame('Loading…');
  if (!target)
    return frame(<Notice kind="info">No publisher is turned on.</Notice>);
  const orgs = targets.value.orgs ?? [];

  const name = nameOf(target);
  const chosen = by === 'units' ? units : records;
  const noun = by === 'units' ? 'unit' : 'record';
  const what = `${chosen.size} ${noun}${chosen.size === 1 ? '' : 's'}`;
  const choose = (next: () => void) => {
    next();
    setAsking(false);
    setResults(undefined);
    setFailure(undefined);
  };

  const send = async () => {
    setAsking(false);
    setBusy(true);
    try {
      const ids = [...chosen.keys()];
      const answer = await api.publishMany(
        target,
        by === 'units' ? { orgs: ids.map(org => ({ org })) } : { records: ids },
      );
      setResults(answer.results);
    } catch (error) {
      setFailure((error as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return frame(
    <>
      {enabled.length > 1 && (
        <SelectField
          label="Publish to"
          value={target}
          onChange={id =>
            choose(() => {
              setPicked(id);
              setUnits(new Map());
              setRecords(new Map());
            })
          }
        >
          {enabled.map(p => (
            <option key={p.id} value={p.id}>
              {nameOf(p.id)}
            </option>
          ))}
        </SelectField>
      )}
      <fieldset style={{ border: 0, padding: 0 }}>
        <legend>What to publish</legend>
        {(
          [
            ['units', 'Whole org units'],
            ['records', 'Single records'],
          ] as const
        ).map(([value, label]) => (
          <label key={value} style={row}>
            <input
              type="radio"
              name="publish-by"
              checked={by === value}
              onChange={() => choose(() => setBy(value))}
            />
            {label}
          </label>
        ))}
      </fieldset>
      {by === 'units' ? (
        <>
          <p>A ticked unit includes the units below it.</p>
          <UnitTree
            units={orgs.filter(u => target in u.publishers)}
            chosen={units}
            toggle={(id, n) => choose(() => setUnits(m => toggled(m, id, n)))}
          />
        </>
      ) : (
        <RecordPicker
          chosen={records}
          toggle={(ref, title) =>
            choose(() => setRecords(m => toggled(m, ref, title)))
          }
        />
      )}
      <ActionButton
        disabled={!chosen.size || busy}
        aria-busy={busy}
        onClick={() => setAsking(true)}
      >
        Publish {what} to {name}
      </ActionButton>
      {asking && (
        <div role="group" aria-label="Confirm">
          <p>
            Send{' '}
            {by === 'units'
              ? `every record of ${[...chosen.values()].join(
                  ', ',
                )} and the units below`
              : what}{' '}
            to {name}? This screen cannot remove a page once it is there.
          </p>
          <div style={{ display: 'flex', gap: 8 }}>
            <ActionButton onClick={send}>Confirm publish</ActionButton>
            <ActionButton onClick={() => setAsking(false)}>Cancel</ActionButton>
          </div>
        </div>
      )}
      <p role="status">
        {busy && 'Publishing. Many records can take a while.'}
        {!busy && results && summary(results)}
      </p>
      {failure && (
        <Notice kind="error">
          Could not publish to {name}: {failure}
        </Notice>
      )}
    </>,
  );
}
