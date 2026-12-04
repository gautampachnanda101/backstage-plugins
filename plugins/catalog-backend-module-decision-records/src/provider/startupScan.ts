import { ConflictError, NotFoundError } from '@backstage/errors';

/** What {@link scanSoonAfterStart} needs; the timers can be replaced in tests. @public */
export interface StartupScanOptions {
  /** the scheduler's `triggerTask` */
  trigger(id: string): Promise<void>;
  id: string;
  delayMs: number;
  retryMs: number;
  attempts: number;
  sleep?: (ms: number) => Promise<void>;
  logger: { warn(message: string): void; info(message: string): void };
}

const realSleep = (ms: number) =>
  new Promise<void>(resolve => {
    setTimeout(resolve, ms).unref();
  });

/**
 * Starts the full scan shortly after every start (CAT-SCHED-1a). Backstage remembers when a scheduled task last ran,
 * so a restart, or a changed configuration, would otherwise wait for the next scheduled run. Never throws.
 * @public
 */
export async function scanSoonAfterStart(o: StartupScanOptions): Promise<void> {
  const sleep = o.sleep ?? realSleep;
  await sleep(o.delayMs);
  for (let attempt = 1; attempt <= o.attempts; attempt++) {
    try {
      await o.trigger(o.id);
      return;
    } catch (e) {
      if (e instanceof ConflictError) return; // already running: nothing to add
      if (!(e instanceof NotFoundError)) {
        o.logger.warn(
          `Could not start the scan after startup: ${(e as Error).message}`,
        );
        return;
      }
      if (attempt < o.attempts) await sleep(o.retryMs);
    }
  }
  o.logger.warn(
    `The scan task "${o.id}" did not appear, so it was not started after startup`,
  );
}
