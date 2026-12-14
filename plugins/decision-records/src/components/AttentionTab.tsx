import { useApi } from '@backstage/core-plugin-api';
import { useCallback, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { decisionRecordsApiRef } from '../api/DecisionRecordsClient';
import type { AttentionKind, AttentionPage, AttentionRank } from '../api/types';
import { AttentionList, ATTENTION_TITLE } from './AttentionList';
import { ATTENTION_KINDS } from './AttentionSection';
import { DemoDataNotice } from './DemoDataNotice';
import { useAsync } from './useAsync';
import { Page, Panel, UnitSelect } from './ui';

const RANKS: Array<{ id: AttentionRank; label: string; how: string }> = [
  {
    id: 'checks',
    label: 'Failing checks',
    how: 'Ranked by how many checks fail, then by how much they weigh.',
  },
  {
    id: 'score',
    label: 'Weighted score',
    how: "Ranked by score, lowest first. A record's score is its health score; a component's is 100 minus the weights of the repository checks it fails.",
  },
  {
    id: 'rules',
    label: 'Fixed rules',
    how: 'Ranked by the first rule an item meets, in the order your organisation set, for example a failing build before a stale branch.',
  },
];

const known = <T extends string>(v: string | null, all: readonly T[]) =>
  all.find(a => a === v);

function Choice(props: {
  label: string;
  value: string;
  onChange(v: string): void;
  options: Array<{ id: string; label: string }>;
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
      <span>{props.label}</span>
      <select
        value={props.value}
        onChange={e => props.onChange(e.target.value)}
        style={{ padding: 6, minHeight: 44 }}
      >
        {props.options.map(o => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * Everything that needs attention first, ranked the way the reader chooses (FE-ATT-2). The rank, the organisation and the kind
 * are kept in the address, so a view can be shared.
 */
export function AttentionTab() {
  const api = useApi(decisionRecordsApiRef);
  const [params, setParams] = useSearchParams();
  const units = useAsync(() => api.orgUnits(), [api]);
  const [chosen, setChosen] = useState<AttentionRank>();
  const onLoaded = useCallback((p: AttentionPage) => setChosen(p.rank), []);
  const set = (name: string, value: string) =>
    setParams(prev => {
      const next = new URLSearchParams(prev);
      if (value) next.set(name, value);
      else next.delete(name);
      return next;
    });

  const rank = known(
    params.get('rank'),
    RANKS.map(r => r.id),
  );
  const kind = known<AttentionKind>(params.get('kind'), ATTENTION_KINDS);
  const unit = params.get('unit') ?? '';
  const shown = rank ?? chosen ?? 'checks';
  const kinds = kind ? [kind] : ATTENTION_KINDS;

  return (
    <Page>
      <DemoDataNotice />
      <div
        role="group"
        aria-label="Filters"
        style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}
      >
        <UnitSelect
          units={units.value ?? []}
          value={unit}
          onChange={v => set('unit', v)}
        />
        <Choice
          label="Rank by"
          value={shown}
          onChange={v => set('rank', v)}
          options={RANKS}
        />
        <Choice
          label="Show"
          value={kind ?? ''}
          onChange={v => set('kind', v)}
          options={[
            { id: '', label: 'All four lists' },
            ...ATTENTION_KINDS.map(k => ({
              id: k,
              label: ATTENTION_TITLE[k],
            })),
          ]}
        />
      </div>
      <Panel
        id="attention"
        title="Fix these first"
        description={RANKS.find(r => r.id === shown)?.how}
      >
        <p style={{ marginTop: 0 }}>
          This is an indicator to read together with the item, not a verdict.
        </p>
        {kinds.map(k => (
          <AttentionList
            key={k}
            kind={k}
            rank={rank}
            unit={unit || undefined}
            limit={10}
            more
            onLoaded={k === kinds[0] ? onLoaded : undefined}
          />
        ))}
      </Panel>
    </Page>
  );
}
