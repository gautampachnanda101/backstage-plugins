import type { HostUsage } from '@gautampachnanda101/plugin-decision-records-common';
import { createUsagePublisher } from './publisher';

const usage: HostUsage = {
  host: 'github.com',
  requests: 3,
  failures: 0,
  retries: 0,
  rateLimited: 0,
  circuitOpen: false,
};

const make = (over: Record<string, unknown> = {}) => {
  const clock = { t: 1_000_000 };
  const post = jest.fn(async (_body: string) => ({ ok: true, status: 204 }));
  const logger = { debug: jest.fn() };
  const publish = createUsagePublisher({
    sources: [{ usage: () => [usage] }, {}],
    post,
    logger,
    now: () => clock.t,
    ...over,
  } as never);
  return { publish, post, logger, clock };
};

describe('createUsagePublisher', () => {
  it('T-CAT-USAGE-1 posts what the providers that have usage report, as JSON, and skips providers that have none', async () => {
    const { publish, post } = make();
    await publish();
    expect(post).toHaveBeenCalledTimes(1);
    expect(JSON.parse(post.mock.calls[0][0])).toEqual([usage]);
  });

  it('T-CAT-USAGE-1 posts nothing while no provider has been called yet', async () => {
    const { publish, post } = make({ sources: [{ usage: () => [] }] });
    await publish();
    expect(post).not.toHaveBeenCalled();
  });

  it('T-CAT-USAGE-1 posts at most once every 10 seconds, and again after that', async () => {
    const { publish, post, clock } = make();
    await publish();
    clock.t += 9_000;
    await publish();
    expect(post).toHaveBeenCalledTimes(1);
    clock.t += 1_500;
    await publish();
    expect(post).toHaveBeenCalledTimes(2);
  });

  it('T-CAT-USAGE-1 a backend that refuses, or is down, is logged at debug level and never throws', async () => {
    const refusing = make({
      post: jest.fn(async () => ({ ok: false, status: 403 })),
    });
    await expect(refusing.publish()).resolves.toBeUndefined();
    expect(refusing.logger.debug).toHaveBeenCalledWith(
      expect.stringContaining('HTTP 403'),
    );
    const down = make({
      post: jest.fn(async () => {
        throw new Error('connection refused');
      }),
    });
    await expect(down.publish()).resolves.toBeUndefined();
    expect(down.logger.debug).toHaveBeenCalledWith(
      expect.stringContaining('connection refused'),
    );
  });
});
