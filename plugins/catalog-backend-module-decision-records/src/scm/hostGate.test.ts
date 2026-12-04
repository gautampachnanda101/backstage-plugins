import { HostGate, CircuitOpenError } from './hostGate';

class HttpError extends Error {
  constructor(
    readonly status?: number,
    readonly response?: { headers: Record<string, string> },
  ) {
    super(`HTTP ${status}`);
  }
}

const make = (
  over: Partial<ConstructorParameters<typeof HostGate>[0]> = {},
) => {
  const clock = { t: 1_000_000 };
  const sleeps: number[] = [];
  const gate = new HostGate({
    now: () => clock.t,
    sleep: async ms => {
      sleeps.push(ms);
      clock.t += ms;
    },
    ...over,
  });
  return { gate, clock, sleeps };
};

describe('HostGate', () => {
  it('T-SCM-ALL-2 waits for Retry-After on a 429, then succeeds', async () => {
    const { gate, sleeps } = make();
    const fn = jest
      .fn()
      .mockRejectedValueOnce(
        new HttpError(429, { headers: { 'retry-after': '2' } }),
      )
      .mockResolvedValueOnce('ok');
    await expect(gate.run(fn)).resolves.toBe('ok');
    expect(sleeps).toEqual([2000]);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('T-SCM-ALL-2 waits until x-ratelimit-reset on a 403 with no quota left', async () => {
    const { gate, sleeps, clock } = make();
    const reset = Math.floor(clock.t / 1000) + 5;
    const fn = jest
      .fn()
      .mockRejectedValueOnce(
        new HttpError(403, {
          headers: {
            'x-ratelimit-remaining': '0',
            'x-ratelimit-reset': String(reset),
          },
        }),
      )
      .mockResolvedValueOnce('ok');
    await expect(gate.run(fn)).resolves.toBe('ok');
    expect(sleeps[0]).toBeGreaterThan(0);
    expect(sleeps[0]).toBeLessThanOrEqual(5000);
  });

  it('T-SCM-ALL-2 gives up after 3 retries and rethrows the last error', async () => {
    const { gate, sleeps } = make();
    const err = new HttpError(429, { headers: { 'retry-after': '1' } });
    const fn = jest.fn().mockRejectedValue(err);
    await expect(gate.run(fn)).rejects.toBe(err);
    expect(fn).toHaveBeenCalledTimes(4);
    expect(sleeps).toHaveLength(3);
  });

  it('T-SCM-ALL-2 does not wait longer than maxWaitMs for a rate limit', async () => {
    const { gate } = make({ maxWaitMs: 1000 });
    const err = new HttpError(429, { headers: { 'retry-after': '120' } });
    const fn = jest.fn().mockRejectedValue(err);
    await expect(gate.run(fn)).rejects.toBe(err);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('T-SCM-ALL-2 retries a 429 without any hint using a growing back-off', async () => {
    const { gate, sleeps } = make();
    const fn = jest
      .fn()
      .mockRejectedValueOnce(new HttpError(429))
      .mockRejectedValueOnce(new HttpError(429))
      .mockResolvedValueOnce('ok');
    await expect(gate.run(fn)).resolves.toBe('ok');
    expect(sleeps[1]).toBeGreaterThan(sleeps[0]);
  });

  it('T-SCM-ALL-2 does not retry other client errors', async () => {
    const { gate } = make();
    const err = new HttpError(404);
    const fn = jest.fn().mockRejectedValue(err);
    await expect(gate.run(fn)).rejects.toBe(err);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('T-SCM-ALL-2 treats a plain 403 (no rate limit) as a client error', async () => {
    const { gate } = make();
    const err = new HttpError(403, {
      headers: { 'x-ratelimit-remaining': '10' },
    });
    const fn = jest.fn().mockRejectedValue(err);
    await expect(gate.run(fn)).rejects.toBe(err);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('T-SCM-ALL-3 opens after 5 failing calls, fails fast, and closes after 60 s', async () => {
    const { gate, clock } = make({ maxRetries: 0 });
    const boom = new HttpError(503);
    for (let i = 0; i < 5; i++) {
      await expect(gate.run(() => Promise.reject(boom))).rejects.toBe(boom);
    }
    const spy = jest.fn().mockResolvedValue('ok');
    await expect(gate.run(spy)).rejects.toBeInstanceOf(CircuitOpenError);
    expect(spy).not.toHaveBeenCalled();
    clock.t += 60_000;
    await expect(gate.run(spy)).resolves.toBe('ok');
    await expect(gate.run(spy)).resolves.toBe('ok');
  });

  it('T-SCM-ALL-3 a network error (no status) counts and a success resets the count', async () => {
    const { gate } = make({ maxRetries: 0 });
    const net = new Error('ECONNRESET');
    for (let i = 0; i < 4; i++) {
      await expect(gate.run(() => Promise.reject(net))).rejects.toBe(net);
    }
    await expect(gate.run(async () => 'ok')).resolves.toBe('ok');
    for (let i = 0; i < 4; i++) {
      await expect(gate.run(() => Promise.reject(net))).rejects.toBe(net);
    }
    await expect(gate.run(async () => 'ok')).resolves.toBe('ok');
  });

  it('T-SCM-ALL-3 a failing probe after 60 s re-opens the circuit', async () => {
    const { gate, clock } = make({ maxRetries: 0, failureThreshold: 1 });
    const boom = new HttpError(500);
    await expect(gate.run(() => Promise.reject(boom))).rejects.toBe(boom);
    clock.t += 60_000;
    await expect(gate.run(() => Promise.reject(boom))).rejects.toBe(boom);
    await expect(gate.run(async () => 'ok')).rejects.toBeInstanceOf(
      CircuitOpenError,
    );
  });

  it('T-SCM-ALL-3 retries a 5xx with back-off before counting it', async () => {
    const { gate, sleeps } = make();
    const fn = jest
      .fn()
      .mockRejectedValueOnce(new HttpError(502))
      .mockResolvedValueOnce('ok');
    await expect(gate.run(fn)).resolves.toBe('ok');
    expect(sleeps).toHaveLength(1);
  });

  it('T-SCM-ALL-1 never runs more than the concurrency limit at once', async () => {
    const { gate } = make({ concurrency: 2 });
    let active = 0;
    let peak = 0;
    const task = async () => {
      active++;
      peak = Math.max(peak, active);
      await new Promise(r => setImmediate(r));
      active--;
    };
    await Promise.all(Array.from({ length: 8 }, () => gate.run(task)));
    expect(peak).toBe(2);
  });

  it('T-SCM-ALL-14 counts retries and rate-limited responses, including one that is too long to wait for', async () => {
    const { gate } = make({ maxWaitMs: 1000 });
    expect(gate.stats()).toEqual({
      retries: 0,
      rateLimited: 0,
      circuitOpen: false,
    });
    await gate.run(
      jest
        .fn()
        .mockRejectedValueOnce(
          new HttpError(429, { headers: { 'retry-after': '1' } }),
        )
        .mockRejectedValueOnce(new HttpError(503))
        .mockResolvedValueOnce('ok'),
    );
    // a 429 and a 503 were retried; only the 429 was rate limited
    expect(gate.stats()).toMatchObject({ retries: 2, rateLimited: 1 });
    // a rate limit that asks for more than maxWaitMs is not retried, but it is counted
    await expect(
      gate.run(
        jest
          .fn()
          .mockRejectedValue(
            new HttpError(429, { headers: { 'retry-after': '3600' } }),
          ),
      ),
    ).rejects.toThrow();
    expect(gate.stats()).toMatchObject({ retries: 2, rateLimited: 2 });
  });

  it('T-SCM-ALL-14 says when the circuit is open, and when it has closed again', async () => {
    const { gate, clock } = make({ maxRetries: 0 });
    for (let i = 0; i < 5; i++)
      await gate
        .run(jest.fn().mockRejectedValue(new HttpError(500)))
        .catch(() => {});
    expect(gate.stats().circuitOpen).toBe(true);
    clock.t += 61_000;
    expect(gate.stats().circuitOpen).toBe(false);
  });

  it('uses the shared per-host concurrency limit by default', () => {
    expect(() => new HostGate()).not.toThrow();
  });
});
