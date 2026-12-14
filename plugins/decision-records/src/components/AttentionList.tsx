import { useApi } from '@backstage/core-plugin-api';
import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { decisionRecordsApiRef } from '../api/DecisionRecordsClient';
import type {
  AttentionKind,
  AttentionPage,
  AttentionRank,
} from '../api/types';
import { entityPath } from './entityLink';
import { usePaged } from './usePaged';
import { DataTable, Notice } from './ui';

/** The names of the four lists. */
export const ATTENTION_TITLE: Record<AttentionKind, string> = {
  adr: 'ADRs',
  rfc: 'RFCs',
  component: 'Components',
  service: 'Services',
};

/**
 * The items of one kind that most need attention, with the checks they fail (MET-ATT-1, MET-ATT-2). The Dashboard and the
 * Attention tab both show this component (FE-ATT-3), and its table is the text form of the list (FE-ATT-5).
 */
export function AttentionList(props: {
  kind: AttentionKind;
  rank?: AttentionRank;
  unit?: string;
  limit?: number;
  /** offer "Show more" to load the rest of the list */
  more?: boolean;
  /** told of the first page, so a page can show the rank the backend chose */
  onLoaded?: (first: AttentionPage) => void;
}) {
  const api = useApi(decisionRecordsApiRef);
  const { kind, rank, unit, limit, onLoaded } = props;
  const list = usePaged(
    cursor => api.attention({ kind, rank, unit, limit, cursor }),
    [api, kind, rank, unit, limit],
  );
  const first = list.first;
  useEffect(() => {
    if (first) onLoaded?.(first);
  }, [first, onLoaded]);
  const title = ATTENTION_TITLE[kind];
  return (
    <div>
      <h3 style={{ margin: '16px 0 8px', fontSize: 15 }}>{title}</h3>
      {list.error && (
        <Notice kind="error">
          Could not load {title}: {list.error.message}
        </Notice>
      )}
      {first && list.items.length === 0 && first.considered > 0 && (
        <p>Nothing needs attention.</p>
      )}
      {first && first.considered === 0 && (
        <Notice kind="info">
          No {title} found yet. If this was only just started, the first scan
          can take a few minutes.
        </Notice>
      )}
      {list.items.length > 0 && (
        <DataTable
          id={`attention-${kind}`}
          caption={`${title} to fix first`}
          rows={list.items}
          rowKey={r => r.ref}
          more={!!list.more}
          columns={[
            {
              id: 'rank',
              label: 'Position',
              numeric: true,
              value: r => r.rank,
            },
            {
              id: 'item',
              label: 'Item',
              value: r => r.title,
              render: r => <Link to={entityPath(r.ref)}>{r.title}</Link>,
            },
            {
              id: 'score',
              label: 'Score',
              numeric: true,
              value: r => r.score,
            },
            {
              id: 'why',
              label: 'Why',
              value: r => r.reasons.map(x => `${x.label} ${x.detail}`).join(' '),
              render: r => (
                <ul style={{ margin: 0, paddingLeft: 18 }}>
                  {r.reasons.map(x => (
                    <li key={x.id}>
                      <strong>{x.label}</strong>: {x.detail}
                    </li>
                  ))}
                </ul>
              ),
            },
          ]}
        />
      )}
      {first && first.unranked > 0 && (
        <p>
          {first.unranked} are not ranked because they have no repository data.
          That is not a failure.
        </p>
      )}
      {props.more && list.more && (
        <button
          type="button"
          onClick={list.more}
          style={{ minHeight: 44, minWidth: 44, marginTop: 12 }}
        >
          Show more
        </button>
      )}
    </div>
  );
}
