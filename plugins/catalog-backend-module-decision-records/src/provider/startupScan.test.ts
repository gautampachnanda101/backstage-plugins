import { ConflictError, NotFoundError } from '@backstage/errors';
import { scanSoonAfterStart } from './startupScan';

const setup = (trigger: jest.Mock) => {
  const sleeps: number[] = [];
  const logger = { warn: jest.fn(), info: jest.fn() };
  return {
    sleeps,
    logger,
    run: () =>
      scanSoonAfterStart({
        trigger,
        id: 'decision-records-full-scan',
        delayMs: 20_000,
        retryMs: 5_000,
        attempts: 3,
        sleep: async ms => {
          sleeps.push(ms);
        },
        logger,
      }),
  };
};

describe('scanSoonAfterStart', () => {
  it('T-CAT-SCHED-3 waits, then triggers the full-scan task once', async () => {
    const trigger = jest.fn(async () => {});
    const t = setup(trigger);
    await t.run();
    expect(t.sleeps).toEqual([20_000]);
    expect(trigger).toHaveBeenCalledTimes(1);
    expect(trigger).toHaveBeenCalledWith('decision-records-full-scan');
  });

  it('T-CAT-SCHED-3 retries while the task does not exist yet', async () => {
    const trigger = jest
      .fn()
      .mockRejectedValueOnce(new NotFoundError('no task'))
      .mockResolvedValueOnce(undefined);
    const t = setup(trigger);
    await t.run();
    expect(t.sleeps).toEqual([20_000, 5_000]);
    expect(trigger).toHaveBeenCalledTimes(2);
  });

  it('T-CAT-SCHED-3 gives up after the bounded number of tries, and says so', async () => {
    const trigger = jest.fn().mockRejectedValue(new NotFoundError('no task'));
    const t = setup(trigger);
    await t.run();
    expect(trigger).toHaveBeenCalledTimes(3);
    expect(t.logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('did not appear'),
    );
  });

  it('T-CAT-SCHED-3 leaves a task that is already running alone', async () => {
    const trigger = jest.fn().mockRejectedValue(new ConflictError('running'));
    const t = setup(trigger);
    await t.run();
    expect(trigger).toHaveBeenCalledTimes(1);
    expect(t.logger.warn).not.toHaveBeenCalled();
  });

  it('T-CAT-SCHED-3 logs any other failure and does not throw', async () => {
    const trigger = jest.fn().mockRejectedValue(new Error('database is down'));
    const t = setup(trigger);
    await expect(t.run()).resolves.toBeUndefined();
    expect(t.logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('database is down'),
    );
  });

  it('T-CAT-SCHED-3 uses real timers when none are given', async () => {
    const trigger = jest.fn(async () => {});
    await scanSoonAfterStart({
      trigger,
      id: 'x',
      delayMs: 0,
      retryMs: 0,
      attempts: 1,
      logger: { warn: jest.fn(), info: jest.fn() },
    });
    expect(trigger).toHaveBeenCalledTimes(1);
  });
});
