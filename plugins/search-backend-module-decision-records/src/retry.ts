import type { SchedulerServiceTaskRunner } from '@backstage/backend-plugin-api';

/** Waits `ms`, or less when `signal` aborts. */
const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>(resolve => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });

export interface RetryOptions {
  /** How many more runs to make after a start-up run that found no records; 0 turns this off. */
  attempts: number;
  intervalMs: number;
  /** The number of documents the latest run indexed. */
  indexed: () => number;
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
}

/**
 * Indexing starts a few seconds after the backend does, before the catalog holds the records, so the first run of a
 * fresh app indexes nothing and the next one would be a whole schedule period away. This runs the first scheduled
 * run again, `intervalMs` apart, until it finds records or the attempts are used up (SRCH-COL-6). Later runs are
 * made once: a kind that has no records at all is not asked for them every period.
 */
export function retryWhenEmpty(
  inner: SchedulerServiceTaskRunner,
  o: RetryOptions,
): SchedulerServiceTaskRunner {
  const sleep = o.sleep ?? wait;
  let started = false;
  return {
    run: task =>
      inner.run({
        ...task,
        fn: async signal => {
          const first = !started;
          started = true;
          await task.fn(signal);
          for (
            let i = 0;
            first && i < o.attempts && o.indexed() === 0 && !signal.aborted;
            i++
          ) {
            await sleep(o.intervalMs, signal);
            if (signal.aborted) return;
            await task.fn(signal);
          }
        },
      }),
  };
}
