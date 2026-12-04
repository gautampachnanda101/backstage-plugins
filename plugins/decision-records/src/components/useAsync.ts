import { DependencyList, useCallback, useEffect, useState } from 'react';

interface AsyncState<T> {
  loading: boolean;
  error?: Error;
  value?: T;
}

/** Runs an async function when its dependencies change; a stale result is ignored. Dependency-free on purpose (ADR019). */
export function useAsyncRetry<T>(
  fn: () => Promise<T>,
  deps: DependencyList,
): AsyncState<T> & { retry(): void } {
  const [state, setState] = useState<AsyncState<T>>({ loading: true });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setState(prev => ({ ...prev, loading: true }));
    fn().then(
      value => !cancelled && setState({ loading: false, value }),
      error => !cancelled && setState({ loading: false, error }),
    );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, attempt]);
  const retry = useCallback(() => setAttempt(a => a + 1), []);
  return { ...state, retry };
}

export function useAsync<T>(
  fn: () => Promise<T>,
  deps: DependencyList,
): AsyncState<T> {
  const { retry: _retry, ...state } = useAsyncRetry(fn, deps);
  return state;
}
