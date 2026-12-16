import { parseHostUsages } from './usage';

const one = {
  host: 'github.com',
  requests: 120,
  failures: 2,
  retries: 3,
  rateLimited: 1,
  circuitOpen: false,
  rateLimit: {
    limit: 5000,
    remaining: 4870,
    resetAt: '2026-12-04T17:00:00.000Z',
  },
};

describe('parseHostUsages', () => {
  it('T-BE-USAGE-1 keeps what is known and drops every other field, so nothing secret can ride along', () => {
    const out = parseHostUsages([
      { ...one, token: 'ghp_secret', url: 'https://x/y', extra: { a: 1 } },
    ]);
    expect(out).toEqual([one]);
    expect(JSON.stringify(out)).not.toMatch(/ghp_secret|https:\/\/x/);
  });

  it('T-BE-USAGE-1 the rate limit is optional (a host that sent none)', () => {
    const { rateLimit: _omit, ...none } = one;
    expect(parseHostUsages([none])).toEqual([none]);
  });

  it('T-BE-USAGE-1 refuses bad numbers, bad times, too many hosts and anything that is not a list', () => {
    expect(() => parseHostUsages([{ ...one, requests: -1 }])).toThrow();
    expect(() => parseHostUsages([{ ...one, requests: 1.5 }])).toThrow();
    expect(() =>
      parseHostUsages([
        { ...one, rateLimit: { ...one.rateLimit, resetAt: 'tomorrow' } },
      ]),
    ).toThrow();
    expect(() => parseHostUsages([{ ...one, host: '' }])).toThrow();
    expect(() =>
      parseHostUsages(Array.from({ length: 21 }, () => one)),
    ).toThrow();
    expect(() => parseHostUsages({ not: 'a list' })).toThrow();
  });
});
