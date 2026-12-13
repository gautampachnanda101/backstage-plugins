import type { SchedulerServiceTaskRunner } from '@backstage/backend-plugin-api';
import { retryWhenEmpty } from './retry';

/** Runs the task once, at once, the way a scheduler does when its time comes. */
const runner = (): SchedulerServiceTaskRunner => ({
  run: async task => task.fn(task.signal ?? new AbortController().signal),
});
const noWait = jest.fn(async () => undefined);

describe('retryWhenEmpty', () => {
  beforeEach(() => noWait.mockClear());

  it('T-SRCH-RETRY-1 runs again after a start-up run that indexed nothing, until it finds records', async () => {
    let indexed = 0;
    const fn = jest.fn(async () => {
      indexed = fn.mock.calls.length === 3 ? 5 : 0;
    });
    await retryWhenEmpty(runner(), {
      attempts: 10,
      intervalMs: 30_000,
      indexed: () => indexed,
      sleep: noWait,
    }).run({ id: 't', fn });
    expect(fn).toHaveBeenCalledTimes(3);
    expect(noWait).toHaveBeenCalledTimes(2);
    expect(noWait).toHaveBeenCalledWith(30_000, expect.anything());
  });

  it('T-SRCH-RETRY-2 gives up after the configured attempts, and 0 attempts means one run only', async () => {
    const fn = jest.fn(async () => undefined);
    await retryWhenEmpty(runner(), {
      attempts: 3,
      intervalMs: 1,
      indexed: () => 0,
      sleep: noWait,
    }).run({ id: 't', fn });
    expect(fn).toHaveBeenCalledTimes(4);
    const once = jest.fn(async () => undefined);
    await retryWhenEmpty(runner(), {
      attempts: 0,
      intervalMs: 1,
      indexed: () => 0,
      sleep: noWait,
    }).run({ id: 't', fn: once });
    expect(once).toHaveBeenCalledTimes(1);
  });

  it('T-SRCH-RETRY-3 retries only at start-up: a later empty run is not retried', async () => {
    const fn = jest.fn(async () => undefined);
    const wrapped = retryWhenEmpty(runner(), {
      attempts: 2,
      intervalMs: 1,
      indexed: () => 0,
      sleep: noWait,
    });
    await wrapped.run({ id: 't', fn });
    expect(fn).toHaveBeenCalledTimes(3);
    await wrapped.run({ id: 't', fn });
    expect(fn).toHaveBeenCalledTimes(4);
  });

  it('T-SRCH-RETRY-4 stops when the run is aborted, and the real wait ends at once on abort', async () => {
    const abort = new AbortController();
    const fn = jest.fn(async () => undefined);
    const sleep = jest.fn(async () => abort.abort());
    await retryWhenEmpty(runner(), {
      attempts: 5,
      intervalMs: 1,
      indexed: () => 0,
      sleep,
    }).run({ id: 't', fn, signal: abort.signal });
    expect(fn).toHaveBeenCalledTimes(1);

    const real = jest.fn(async () => undefined);
    const ctl = new AbortController();
    const started = Date.now();
    const p = retryWhenEmpty(runner(), {
      attempts: 1,
      intervalMs: 60_000,
      indexed: () => 0,
    }).run({ id: 't', fn: real, signal: ctl.signal });
    setTimeout(() => ctl.abort(), 20);
    await p;
    expect(Date.now() - started).toBeLessThan(5_000);
    expect(real).toHaveBeenCalledTimes(1);
  });

  it('a scheduler that gives no signal still works', async () => {
    const fn = jest.fn(async () => undefined);
    await retryWhenEmpty(runner(), {
      attempts: 1,
      intervalMs: 1,
      indexed: () => 1,
      sleep: noWait,
    }).run({ id: 't', fn });
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
