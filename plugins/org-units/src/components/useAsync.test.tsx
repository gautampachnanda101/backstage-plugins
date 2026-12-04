import { act, renderHook, waitFor } from '@testing-library/react';
import { useAsync, useAsyncRetry } from './useAsync';

describe('useAsync', () => {
  it('reports loading, then the value', async () => {
    const { result } = renderHook(() => useAsync(async () => 42, []));
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.value).toBe(42));
    expect(result.current.loading).toBe(false);
  });

  it('reports a failure', async () => {
    const { result } = renderHook(() =>
      useAsync(async () => {
        throw new Error('bad');
      }, []),
    );
    await waitFor(() => expect(result.current.error?.message).toBe('bad'));
  });

  it('re-runs when dependencies change and ignores results of a superseded run', async () => {
    let release: (v: string) => void = () => {};
    const fn = jest.fn((dep: string) =>
      dep === 'a'
        ? new Promise<string>(r => {
            release = r;
          })
        : Promise.resolve('b-result'),
    );
    const { result, rerender } = renderHook(
      ({ dep }) => useAsync(() => fn(dep), [dep]),
      { initialProps: { dep: 'a' } },
    );
    rerender({ dep: 'b' });
    await waitFor(() => expect(result.current.value).toBe('b-result'));
    release('a-result');
    await Promise.resolve();
    expect(result.current.value).toBe('b-result');
  });

  it('ignores a failure of a superseded run', async () => {
    let fail: (e: Error) => void = () => {};
    const { result, rerender } = renderHook(
      ({ dep }) =>
        useAsync(
          () =>
            dep === 'a'
              ? new Promise<string>((_, r) => {
                  fail = r;
                })
              : Promise.resolve('ok'),
          [dep],
        ),
      { initialProps: { dep: 'a' } },
    );
    rerender({ dep: 'b' });
    await waitFor(() => expect(result.current.value).toBe('ok'));
    fail(new Error('stale'));
    await Promise.resolve();
    expect(result.current.error).toBeUndefined();
  });

  it('retry runs the function again', async () => {
    const fn = jest.fn(async () => 'x');
    const { result } = renderHook(() => useAsyncRetry(fn, []));
    await waitFor(() => expect(result.current.value).toBe('x'));
    act(() => result.current.retry());
    await waitFor(() => expect(fn).toHaveBeenCalledTimes(2));
  });
});
