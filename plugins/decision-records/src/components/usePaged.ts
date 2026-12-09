import { DependencyList, useEffect, useState } from 'react';
import type { Page } from '../api/types';

/** Loads a list a page at a time: the first page replaces the list, "more" appends the next (ADR011). */
export function usePaged<P extends Page<unknown>>(
  fetch: (cursor?: string) => Promise<P>,
  deps: DependencyList,
) {
  const [items, setItems] = useState<P['items']>([]);
  const [first, setFirst] = useState<P>();
  const [next, setNext] = useState<string>();
  const [cursor, setCursor] = useState<string>();
  const [error, setError] = useState<Error>();
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setCursor(undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetch(cursor)
      .then(p => {
        if (cancelled) return;
        setItems(prev =>
          cursor ? ([...prev, ...p.items] as P['items']) : p.items,
        );
        if (!cursor) setFirst(p);
        setNext(p.nextCursor);
        setError(undefined);
      })
      .catch(e => !cancelled && setError(e))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, cursor]);

  return {
    items,
    first,
    error,
    loading,
    more: next && !loading ? () => setCursor(next) : undefined,
  };
}
